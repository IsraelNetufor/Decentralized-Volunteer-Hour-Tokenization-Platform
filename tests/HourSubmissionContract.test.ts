import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, stringAsciiCV, uintCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 200;
const ERR_NOT_VOLUNTEER = 201;
const ERR_NOT_ORGANIZATION = 202;
const ERR_SUBMISSION_NOT_FOUND = 203;
const ERR_UNAUTHORIZED = 204;
const ERR_INVALID_STATUS = 205;
const ERR_INVALID_HOURS = 206;
const ERR_INVALID_DESCRIPTION = 209;
const ERR_INVALID_EVIDENCE = 210;
const ERR_MAX_SUBMISSIONS_EXCEEDED = 211;
const ERR_INVALID_REJECTION_REASON = 212;
const ERR_AUTHORITY_NOT_VERIFIED = 213;
const ERR_INVALID_UPDATE_PARAM = 214;
const ERR_INVALID_MAX_HOURS = 216;
const ERR_INVALID_MIN_HOURS = 217;
const ERR_INVALID_LOCATION = 218;
const ERR_INVALID_CATEGORY = 219;
const ERR_INVALID_START_TIME = 220;

interface Submission {
  volunteer: string;
  org: string;
  hours: number;
  status: string;
  timestamp: number;
  description: string;
  evidenceUrl: string;
  location: string;
  category: string;
  startTime: number;
  endTime: number;
}

interface SubmissionUpdate {
  updateHours: number;
  updateDescription: string;
  updateTimestamp: number;
  updater: string;
}

interface Result<T> {
  ok: boolean;
  value: T;
}

class HourSubmissionContractMock {
  state: {
    nextSubmissionId: number;
    maxSubmissions: number;
    submissionFee: number;
    authorityContract: string | null;
    maxHoursPerSubmission: number;
    minHoursPerSubmission: number;
    submissions: Map<number, Submission>;
    submissionUpdates: Map<number, SubmissionUpdate>;
    rejectionReasons: Map<number, string>;
  } = {
    nextSubmissionId: 0,
    maxSubmissions: 10000,
    submissionFee: 10,
    authorityContract: null,
    maxHoursPerSubmission: 100,
    minHoursPerSubmission: 1,
    submissions: new Map(),
    submissionUpdates: new Map(),
    rejectionReasons: new Map(),
  };
  blockHeight: number = 0;
  caller: string = "ST1VOLUNTEER";
  roles: Map<string, string> = new Map([["ST1VOLUNTEER", "volunteer"], ["ST2ORG", "organization"]]);
  stxTransfers: Array<{ amount: number; from: string; to: string | null }> = [];

  constructor() {
    this.reset();
  }

  reset() {
    this.state = {
      nextSubmissionId: 0,
      maxSubmissions: 10000,
      submissionFee: 10,
      authorityContract: null,
      maxHoursPerSubmission: 100,
      minHoursPerSubmission: 1,
      submissions: new Map(),
      submissionUpdates: new Map(),
      rejectionReasons: new Map(),
    };
    this.blockHeight = 0;
    this.caller = "ST1VOLUNTEER";
    this.roles = new Map([["ST1VOLUNTEER", "volunteer"], ["ST2ORG", "organization"]]);
    this.stxTransfers = [];
  }

  getUserRole(principal: string): Result<string> {
    const role = this.roles.get(principal);
    return role ? { ok: true, value: role } : { ok: false, value: "" };
  }

  setAuthorityContract(contractPrincipal: string): Result<boolean> {
    if (contractPrincipal === "SP000000000000000000002Q6VF78") {
      return { ok: false, value: false };
    }
    if (this.state.authorityContract !== null) {
      return { ok: false, value: false };
    }
    this.state.authorityContract = contractPrincipal;
    return { ok: true, value: true };
  }

  setSubmissionFee(newFee: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    this.state.submissionFee = newFee;
    return { ok: true, value: true };
  }

  setMaxHoursPerSubmission(newMax: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newMax <= 0) return { ok: false, value: false };
    this.state.maxHoursPerSubmission = newMax;
    return { ok: true, value: true };
  }

  setMinHoursPerSubmission(newMin: number): Result<boolean> {
    if (!this.state.authorityContract) return { ok: false, value: false };
    if (newMin <= 0) return { ok: false, value: false };
    this.state.minHoursPerSubmission = newMin;
    return { ok: true, value: true };
  }

  submitHours(
    org: string,
    hours: number,
    description: string,
    evidenceUrl: string,
    location: string,
    category: string,
    startTime: number,
    endTime: number
  ): Result<number> {
    if (this.state.nextSubmissionId >= this.state.maxSubmissions) return { ok: false, value: ERR_MAX_SUBMISSIONS_EXCEEDED };
    if (this.getUserRole(this.caller).value !== "volunteer") return { ok: false, value: ERR_NOT_VOLUNTEER };
    if (this.getUserRole(org).value !== "organization") return { ok: false, value: ERR_NOT_ORGANIZATION };
    if (hours < this.state.minHoursPerSubmission || hours > this.state.maxHoursPerSubmission) return { ok: false, value: ERR_INVALID_HOURS };
    if (!description || description.length > 256) return { ok: false, value: ERR_INVALID_DESCRIPTION };
    if (evidenceUrl.length > 100) return { ok: false, value: ERR_INVALID_EVIDENCE };
    if (location.length > 100) return { ok: false, value: ERR_INVALID_LOCATION };
    if (!["education", "health", "environment", "community"].includes(category)) return { ok: false, value: ERR_INVALID_CATEGORY };
    if (startTime <= 0 || endTime <= startTime || startTime < this.blockHeight) return { ok: false, value: ERR_INVALID_START_TIME };
    if (!this.state.authorityContract) return { ok: false, value: ERR_AUTHORITY_NOT_VERIFIED };

    this.stxTransfers.push({ amount: this.state.submissionFee, from: this.caller, to: this.state.authorityContract });

    const id = this.state.nextSubmissionId;
    const submission: Submission = {
      volunteer: this.caller,
      org,
      hours,
      status: "pending",
      timestamp: this.blockHeight,
      description,
      evidenceUrl,
      location,
      category,
      startTime,
      endTime,
    };
    this.state.submissions.set(id, submission);
    this.state.nextSubmissionId++;
    return { ok: true, value: id };
  }

  approveSubmission(id: number): Result<boolean> {
    const sub = this.state.submissions.get(id);
    if (!sub) return { ok: false, value: false };
    if (this.caller !== sub.org) return { ok: false, value: false };
    if (sub.status !== "pending") return { ok: false, value: false };
    this.state.submissions.set(id, { ...sub, status: "approved" });
    return { ok: true, value: true };
  }

  rejectSubmission(id: number, reason: string): Result<boolean> {
    const sub = this.state.submissions.get(id);
    if (!sub) return { ok: false, value: false };
    if (this.caller !== sub.org) return { ok: false, value: false };
    if (sub.status !== "pending") return { ok: false, value: false };
    if (!reason || reason.length > 256) return { ok: false, value: false };
    this.state.submissions.set(id, { ...sub, status: "rejected" });
    this.state.rejectionReasons.set(id, reason);
    return { ok: true, value: true };
  }

  updateSubmission(id: number, newHours: number, newDescription: string): Result<boolean> {
    const sub = this.state.submissions.get(id);
    if (!sub) return { ok: false, value: false };
    if (this.caller !== sub.volunteer) return { ok: false, value: false };
    if (sub.status !== "pending") return { ok: false, value: false };
    if (newHours < this.state.minHoursPerSubmission || newHours > this.state.maxHoursPerSubmission) return { ok: false, value: false };
    if (!newDescription || newDescription.length > 256) return { ok: false, value: false };
    this.state.submissions.set(id, { ...sub, hours: newHours, description: newDescription, timestamp: this.blockHeight });
    this.state.submissionUpdates.set(id, {
      updateHours: newHours,
      updateDescription: newDescription,
      updateTimestamp: this.blockHeight,
      updater: this.caller,
    });
    return { ok: true, value: true };
  }

  getSubmissionCount(): Result<number> {
    return { ok: true, value: this.state.nextSubmissionId };
  }
}

describe("HourSubmissionContract", () => {
  let contract: HourSubmissionContractMock;

  beforeEach(() => {
    contract = new HourSubmissionContractMock();
    contract.reset();
  });

  it("submits hours successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    expect(result.ok).toBe(true);
    expect(result.value).toBe(0);
    const sub = contract.state.submissions.get(0);
    expect(sub?.hours).toBe(5);
    expect(sub?.status).toBe("pending");
    expect(contract.stxTransfers).toEqual([{ amount: 10, from: "ST1VOLUNTEER", to: "ST3AUTH" }]);
  });

  it("rejects submission without authority", () => {
    const result = contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_AUTHORITY_NOT_VERIFIED);
  });

  it("rejects invalid hours", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.submitHours(
      "ST2ORG",
      0,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_HOURS);
  });

  it("approves submission successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    contract.caller = "ST2ORG";
    const result = contract.approveSubmission(0);
    expect(result.ok).toBe(true);
    const sub = contract.state.submissions.get(0);
    expect(sub?.status).toBe("approved");
  });

  it("rejects approval by unauthorized", () => {
    contract.setAuthorityContract("ST3AUTH");
    contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    const result = contract.approveSubmission(0);
    expect(result.ok).toBe(false);
  });

  it("rejects submission successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    contract.caller = "ST2ORG";
    const result = contract.rejectSubmission(0, "Insufficient evidence");
    expect(result.ok).toBe(true);
    const sub = contract.state.submissions.get(0);
    expect(sub?.status).toBe("rejected");
    expect(contract.state.rejectionReasons.get(0)).toBe("Insufficient evidence");
  });

  it("updates submission successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    const result = contract.updateSubmission(0, 10, "Updated help with event");
    expect(result.ok).toBe(true);
    const sub = contract.state.submissions.get(0);
    expect(sub?.hours).toBe(10);
    expect(sub?.description).toBe("Updated help with event");
  });

  it("sets max hours successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.setMaxHoursPerSubmission(200);
    expect(result.ok).toBe(true);
    expect(contract.state.maxHoursPerSubmission).toBe(200);
  });

  it("sets min hours successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.setMinHoursPerSubmission(2);
    expect(result.ok).toBe(true);
    expect(contract.state.minHoursPerSubmission).toBe(2);
  });

  it("sets submission fee successfully", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.setSubmissionFee(20);
    expect(result.ok).toBe(true);
    expect(contract.state.submissionFee).toBe(20);
  });

  it("returns correct submission count", () => {
    contract.setAuthorityContract("ST3AUTH");
    contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "community",
      100,
      105
    );
    const result = contract.getSubmissionCount();
    expect(result.ok).toBe(true);
    expect(result.value).toBe(1);
  });

  it("rejects invalid category", () => {
    contract.setAuthorityContract("ST3AUTH");
    const result = contract.submitHours(
      "ST2ORG",
      5,
      "Helped with event",
      "https://evidence.com",
      "City Hall",
      "invalid",
      100,
      105
    );
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_CATEGORY);
  });

  it("parses parameters with Clarity types", () => {
    const desc = stringUtf8CV("TestDesc");
    const cat = stringAsciiCV("community");
    const hours = uintCV(5);
    expect(desc.value).toBe("TestDesc");
    expect(cat.value).toBe("community");
    expect(hours.value).toEqual(BigInt(5));
  });
});