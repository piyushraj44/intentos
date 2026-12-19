import { execFileSync } from "node:child_process";
import { existsSync, openSync, readSync, closeSync, statSync } from "node:fs";
import { homedir } from "node:os";

export const MLX_PORT = 8088;

export function portListening(port: number): boolean {
  try {
    const out = execFileSync("/usr/sbin/lsof", ["-nP", `-iTCP:${port}`, "-sTCP:LISTEN"], { encoding: "utf8", timeout: 5000 });
    return out.trim().split("\n").length > 1;
  } catch {
    return false;
  }
}

export interface LogWindow {
  logMonitored: boolean;
  postRequests: number | null;
  otherRequests: number | null;
}

export class RequestLogWatch {
  private readonly path: string | null;
  private offset = 0;
  constructor(path: string | undefined) {
    this.path = path && existsSync(path) ? path : null;
  }
  get monitored(): boolean {
    return this.path !== null;
  }
  mark(): void {
    if (this.path) this.offset = statSync(this.path).size;
  }
  read(): LogWindow {
    if (!this.path) return { logMonitored: false, postRequests: null, otherRequests: null };
    const size = statSync(this.path).size;
    const len = Math.max(0, size - this.offset);
    const buf = Buffer.alloc(len);
    if (len > 0) {
      const fd = openSync(this.path, "r");
      readSync(fd, buf, 0, len, this.offset);
      closeSync(fd);
    }
    const text = buf.toString("utf8");
    const lines = text.split("\n").filter((l) => /"(GET|POST|PUT|DELETE|PATCH|HEAD|OPTIONS) /.test(l));
    const post = lines.filter((l) => /"POST /.test(l)).length;
    return { logMonitored: true, postRequests: post, otherRequests: lines.length - post };
  }
}

export function redact(text: string): string {
  const home = homedir();
  return text.split(home).join("~").replace(/\/private\/tmp\/[^\s"']+/g, "<tmp>").replace(/\/var\/folders\/[^\s"']+/g, "<tmp>");
}
