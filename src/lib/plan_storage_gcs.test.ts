import { describe, it, expect, vi, beforeEach } from "vitest";
import * as fs from "fs";
import * as os from "os";
import * as path from "path";
import {
  downloadPlanFromGCS,
  newGCSClient,
  uploadPlanToGCS,
} from "./plan_storage";

const save = vi.fn();
const download = vi.fn();
const file = vi.fn(() => ({ save, download }));
const bucket = vi.fn(() => ({ file }));
const storageOptions: unknown[] = [];

vi.mock("@google-cloud/storage", () => ({
  Storage: class MockStorage {
    bucket = bucket;
    constructor(options: unknown) {
      storageOptions.push(options);
    }
  },
}));

describe("newGCSClient", () => {
  beforeEach(() => {
    storageOptions.length = 0;
    vi.unstubAllEnvs();
  });

  it("passes a placeholder project ID so the client doesn't look one up", () => {
    vi.stubEnv("GOOGLE_CLOUD_PROJECT", "");
    vi.stubEnv("GCLOUD_PROJECT", "");
    newGCSClient();
    expect(storageOptions).toStrictEqual([{ projectId: "_" }]);
  });

  it("uses GOOGLE_CLOUD_PROJECT when it is set", () => {
    vi.stubEnv("GOOGLE_CLOUD_PROJECT", "my-project");
    newGCSClient();
    expect(storageOptions).toStrictEqual([{ projectId: "my-project" }]);
  });
});

describe("uploadPlanToGCS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("uploads the plan file under a run-scoped object name and returns its hash", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tfaction-gcs-"));
    const planPath = path.join(dir, "tfplan.binary");
    fs.writeFileSync(planPath, "plan");

    const result = await uploadPlanToGCS(
      {
        bucket: "my-bucket",
        keyPrefix: "plans",
        runId: "1001",
        attempt: "2",
        target: "gcp/dev",
      },
      planPath,
    );

    expect(bucket).toHaveBeenCalledWith("my-bucket");
    expect(file).toHaveBeenCalledWith("plans/1001/2/gcp/dev/plan.out");
    expect(save).toHaveBeenCalledWith(Buffer.from("plan"), {
      resumable: false,
    });
    expect(result).toStrictEqual({
      key: "plans/1001/2/gcp/dev/plan.out",
      // SHA-256 of "plan"
      hash: "64879f7d6b960a01909762d911a32d4582c20010c5641ee90278b644a9e3b525",
    });
  });

  it("defaults the object name prefix to tfaction_plan/", async () => {
    const dir = fs.mkdtempSync(path.join(os.tmpdir(), "tfaction-gcs-"));
    const planPath = path.join(dir, "tfplan.binary");
    fs.writeFileSync(planPath, "plan");

    const result = await uploadPlanToGCS(
      { bucket: "my-bucket", runId: "1", attempt: "1", target: "t" },
      planPath,
    );

    expect(result.key).toBe("tfaction_plan/1/1/t/plan.out");
  });
});

describe("downloadPlanFromGCS", () => {
  beforeEach(() => {
    vi.clearAllMocks();
  });

  it("downloads the object to dest named by its basename", async () => {
    const result = await downloadPlanFromGCS(
      "my-bucket",
      "tfaction_plan/1001/1/gcp/dev/plan.out",
      "/tmp/dest",
    );

    expect(bucket).toHaveBeenCalledWith("my-bucket");
    expect(file).toHaveBeenCalledWith("tfaction_plan/1001/1/gcp/dev/plan.out");
    expect(download).toHaveBeenCalledWith({
      destination: "/tmp/dest/plan.out",
    });
    expect(result).toBe("/tmp/dest/plan.out");
  });
});
