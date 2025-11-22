// File: tests/vpoints-token.test.ts
import { describe, it, expect, beforeEach } from "vitest";
import { stringUtf8CV, uintCV, someCV, noneCV, bufferCV } from "@stacks/transactions";

const ERR_NOT_AUTHORIZED = 1;
const ERR_PAUSED = 2;
const ERR_BLACKLISTED_SENDER = 3;
const ERR_BLACKLISTED_RECIPIENT = 4;
const ERR_INVALID_AMOUNT = 5;
const ERR_AUTHORITY_NOT_SET = 6;
const ERR_INVALID_PRINCIPAL = 7;
const ERR_URI_TOO_LONG = 8;
const ERR_ALREADY_SET_AUTHORITY = 9;
const ERR_INSUFFICIENT_BALANCE = 10;
const ERR_INVALID_RATE = 14;
const ERR_MINT_PAUSED = 15;
const ERR_INVALID_MEMO = 17;

interface Result<T> {
  ok: boolean;
  value: T;
}

class VPointsTokenMock {
  state: {
    balances: Map<string, bigint>;
    totalSupply: bigint;
    paused: boolean;
    mintPaused: boolean;
    tokenUri: string | null;
    authorityContract: string | null;
    contractOwner: string;
    pendingOwner: string | null;
    pointsRate: bigint;
    blacklisted: Map<string, boolean>;
  } = {
    balances: new Map(),
    totalSupply: 0n,
    paused: false,
    mintPaused: false,
    tokenUri: "https://volunteerchain.xyz/metadata/vpoints.json",
    authorityContract: null,
    contractOwner: "ST1OWNER",
    pendingOwner: null,
    pointsRate: 100n,
    blacklisted: new Map(),
  };

  caller: string = "ST1OWNER";

  private isOwner(): boolean {
    return this.caller === this.state.contractOwner;
  }

  private isAuthorityOrOwner(): boolean {
    return this.isOwner() || this.state.authorityContract === this.caller;
  }

  transfer(amount: bigint, to: string, memo?: Buffer): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (this.state.blacklisted.get(this.caller)) return { ok: false, value: ERR_BLACKLISTED_SENDER };
    if (this.state.blacklisted.get(to)) return { ok: false, value: ERR_BLACKLISTED_RECIPIENT };
    if (amount <= 0n) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (to === "contract-self-placeholder") return { ok: false, value: ERR_INVALID_PRINCIPAL };
    if ((this.state.balances.get(this.caller) || 0n) < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    this.state.balances.set(this.caller, (this.state.balances.get(this.caller) || 0n) - amount);
    this.state.balances.set(to, (this.state.balances.get(to) || 0n) + amount);
    return { ok: true, value: true };
  }

  mintForHours(hours: bigint, volunteer: string, memo?: Buffer): Result<bigint> {
    if (!this.isAuthorityOrOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.mintPaused) return { ok: false, value: ERR_MINT_PAUSED };
    const amount = hours * this.state.pointsRate;
    if (amount <= 0n) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (volunteer === "contract-self-placeholder") return { ok: false, value: ERR_INVALID_PRINCIPAL };
    if (this.state.blacklisted.get(volunteer)) return { ok: false, value: ERR_BLACKLISTED_RECIPIENT };
    this.state.totalSupply += amount;
    this.state.balances.set(volunteer, (this.state.balances.get(volunteer) || 0n) + amount);
    return { ok: true, value: amount };
  }

  mint(amount: bigint, to: string, memo?: Buffer): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (amount <= 0n) return { ok: false, value: ERR_INVALID_AMOUNT };
    if (to === "contract-self-placeholder") return { ok: false, value: ERR_INVALID_PRINCIPAL };
    if (this.state.blacklisted.get(to)) return { ok: false, value: ERR_BLACKLISTED_RECIPIENT };
    this.state.totalSupply += amount;
    this.state.balances.set(to, (this.state.balances.get(to) || 0n) + amount);
    return { ok: true, value: true };
  }

  burn(amount: bigint, memo?: Buffer): Result<boolean> {
    if (this.state.paused) return { ok: false, value: ERR_PAUSED };
    if (this.state.blacklisted.get(this.caller)) return { ok: false, value: ERR_BLACKLISTED_SENDER };
    if (amount <= 0n) return { ok: false, value: ERR_INVALID_AMOUNT };
    const balance = this.state.balances.get(this.caller) || 0n;
    if (balance < amount) return { ok: false, value: ERR_INSUFFICIENT_BALANCE };
    this.state.balances.set(this.caller, balance - amount);
    this.state.totalSupply -= amount;
    return { ok: true, value: true };
  }

  setPointsRate(newRate: bigint): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newRate <= 0n) return { ok: false, value: ERR_INVALID_RATE };
    this.state.pointsRate = newRate;
    return { ok: true, value: true };
  }

  setPaused(newPaused: boolean): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.paused = newPaused;
    return { ok: true, value: true };
  }

  setMintPaused(newPaused: boolean): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.mintPaused = newPaused;
    return { ok: true, value: true };
  }

  setTokenUri(newUri: string): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (newUri.length > 256) return { ok: false, value: ERR_URI_TOO_LONG };
    this.state.tokenUri = newUri;
    return { ok: true, value: true };
  }

  setBlacklisted(account: string, blacklisted: boolean): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.blacklisted.set(account, blacklisted);
    return { ok: true, value: true };
  }

  setAuthorityContract(newAuthority: string): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    if (this.state.authorityContract !== null) return { ok: false, value: ERR_ALREADY_SET_AUTHORITY };
    this.state.authorityContract = newAuthority;
    return { ok: true, value: true };
  }

  transferOwnership(newOwner: string): Result<boolean> {
    if (!this.isOwner()) return { ok: false, value: ERR_NOT_AUTHORIZED };
    this.state.pendingOwner = newOwner;
    return { ok: true, value: true };
  }

  acceptOwnership(): Result<boolean> {
    if (this.state.pendingOwner !== this.caller) return { ok: false, value: ERR_OWNERSHIP-TRANSFER-NOT-INITIATED };
    this.state.contractOwner = this.caller;
    this.state.pendingOwner = null;
    return { ok: true, value: true };
  }

  getBalance(account: string): bigint {
    return this.state.balances.get(account) || 0n;
  }

  getTotalSupply(): bigint {
    return this.state.totalSupply;
  }

  getTokenUri(): string | null {
    return this.state.tokenUri;
  }

  getPointsRate(): bigint {
    return this.state.pointsRate;
  }
}

describe("VPointsToken", () => {
  let token: VPointsTokenMock;

  beforeEach(() => {
    token = new VPointsTokenMock();
    token.caller = "ST1OWNER";
    token.state = {
      balances: new Map(),
      totalSupply: 0n,
      paused: false,
      mintPaused: false,
      tokenUri: "https://volunteerchain.xyz/metadata/vpoints.json",
      authorityContract: null,
      contractOwner: "ST1OWNER",
      pendingOwner: null,
      pointsRate: 100n,
      blacklisted: new Map(),
    };
  });

  it("mints points for hours successfully as authority", () => {
    token.setAuthorityContract("ST2AUTH");
    token.caller = "ST2AUTH";
    const result = token.mintForHours(50n, "ST3VOLUNTEER", Buffer.from("submission-123"));
    expect(result.ok).toBe(true);
    expect(result.value).toBe(5000n);
    expect(token.getBalance("ST3VOLUNTEER")).toBe(5000n);
    expect(token.getTotalSupply()).toBe(5000n);
  });

  it("mints admin amount as owner", () => {
    const result = token.mint(10000n, "ST3VOLUNTEER");
    expect(result.ok).toBe(true);
    expect(token.getBalance("ST3VOLUNTEER")).toBe(10000n);
  });

  it("rejects mint-for-hours if not authority or owner", () => {
    token.caller = "ST3HACKER";
    const result = token.mintForHours(10n, "ST3VOLUNTEER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_NOT_AUTHORIZED);
  });

  it("rejects mint-for-hours when mint is paused", () => {
    token.setMintPaused(true);
    token.caller = "ST1OWNER";
    const result = token.mintForHours(10n, "ST3VOLUNTEER");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_MINT_PAUSED);
  });

  it("transfers successfully", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.caller = "ST3VOLUNTEER";
    const result = token.transfer(5000n, "ST4RECIPIENT", Buffer.from("donation"));
    expect(result.ok).toBe(true);
    expect(token.getBalance("ST3VOLUNTEER")).toBe(5000n);
    expect(token.getBalance("ST4RECIPIENT")).toBe(5000n);
  });

  it("rejects transfer when paused", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.setPaused(true);
    token.caller = "ST3VOLUNTEER";
    const result = token.transfer(1000n, "ST4RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_PAUSED);
  });

  it("rejects transfer from blacklisted sender", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.setBlacklisted("ST3VOLUNTEER", true);
    token.caller = "ST3VOLUNTEER";
    const result = token.transfer(1000n, "ST4RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_BLACKLISTED_SENDER);
  });

  it("rejects transfer to blacklisted recipient", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.setBlacklisted("ST4RECIPIENT", true);
    token.caller = "ST3VOLUNTEER";
    const result = token.transfer(1000n, "ST4RECIPIENT");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_BLACKLISTED_RECIPIENT);
  });

  it("rejects transfer to contract itself", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.caller = "ST3VOLUNTEER";
    const result = token.transfer(1000n, "contract-self-placeholder");
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_PRINCIPAL);
  });

  it("burns successfully", () => {
    token.caller = "ST1OWNER";
    token.mint(10000n, "ST3VOLUNTEER");
    token.caller = "ST3VOLUNTEER";
    const result = token.burn(4000n);
    expect(result.ok).toBe(true);
    expect(token.getBalance("ST3VOLUNTEER")).toBe(6000n);
    expect(token.getTotalSupply()).toBe(6000n);
  });

  it("sets points rate successfully", () => {
    const result = token.setPointsRate(200n);
    expect(result.ok).toBe(true);
    expect(token.getPointsRate()).toBe(200n);
  });

  it("rejects invalid rate", () => {
    const result = token.setPointsRate(0n);
    expect(result.ok).toBe(false);
    expect(result.value).toBe(ERR_INVALID_RATE);
  });

  it("transfers ownership correctly", () => {
    token.transferOwnership("ST2NEWOWNER");
    token.caller = "ST2NEWOWNER";
    const result = token.acceptOwnership();
    expect(result.ok).toBe(true);
    expect(token.state.contractOwner).toBe("ST2NEWOWNER");
  });

  it("sets authority contract once", () => {
    const result = token.setAuthorityContract("ST2AUTH");
    expect(result.ok).toBe(true);
    expect(token.state.authorityContract).toBe("ST2AUTH");
    const result2 = token.setAuthorityContract("ST3AUTH");
    expect(result2.ok).toBe(false);
    expect(result2.value).toBe(ERR_ALREADY_SET_AUTHORITY);
  }); 
});