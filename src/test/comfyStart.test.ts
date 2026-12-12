// Tests for src/ai/comfyStart.ts: working out how to start ComfyUI from its installation folder.

import { describe, it } from "node:test";
import * as assert from "node:assert/strict";
import { findStartCommand, isLocalHost, portOf } from "../ai/comfyStart";

/** A fake file system that contains exactly the given files. */
const files = (...paths: string[]) => (path: string) => paths.includes(path);

describe("isLocalHost and portOf", () => {
  it("recognises addresses of this computer only", () => {
    assert.ok(isLocalHost('http://127.0.0.1:8188'));
    assert.ok(isLocalHost('http://localhost:8188/'));
    assert.ok(!isLocalHost('http://192.168.1.20:8188'));
    assert.ok(!isLocalHost('not an address'));
  });

  it("reads the port, with the protocol's default when none is given", () => {
    assert.equal(portOf('http://127.0.0.1:8188'), '8188');
    assert.equal(portOf('http://localhost'), '80');
  });
});

describe("findStartCommand", () => {
  it("uses the virtual environment of a manual installation on Windows", () => {
    const command = findStartCommand('C:\\Apps\\ComfyUI', 'http://127.0.0.1:8188',
      files('C:\\Apps\\ComfyUI\\main.py', 'C:\\Apps\\ComfyUI\\venv\\Scripts\\python.exe'), true);
    assert.deepEqual(command, {
      program: 'C:\\Apps\\ComfyUI\\venv\\Scripts\\python.exe',
      args: ['main.py', '--listen', '127.0.0.1', '--port', '8188'],
      cwd: 'C:\\Apps\\ComfyUI',
    });
  });

  it("uses the bundled Python of the Windows portable build", () => {
    const command = findStartCommand('D:\\ComfyUI_windows_portable\\', 'http://localhost:9000',
      files('D:\\ComfyUI_windows_portable\\python_embeded\\python.exe', 'D:\\ComfyUI_windows_portable\\ComfyUI\\main.py'), true);
    assert.equal(command?.program, 'D:\\ComfyUI_windows_portable\\python_embeded\\python.exe');
    assert.deepEqual(command?.args, ['-s', 'D:\\ComfyUI_windows_portable\\ComfyUI\\main.py', '--windows-standalone-build', '--port', '9000']);
  });

  it("falls back to the system Python, and gives up for a folder without ComfyUI", () => {
    assert.equal(findStartCommand('/opt/comfy', 'http://127.0.0.1:8188', files('/opt/comfy/main.py'), false)?.program, 'python3');
    assert.equal(findStartCommand('/opt/comfy', 'http://127.0.0.1:8188', files('/opt/comfy/main.py', '/opt/comfy/.venv/bin/python'), false)?.program, '/opt/comfy/.venv/bin/python');
    assert.equal(findStartCommand('C:\\Empty', 'http://127.0.0.1:8188', files(), true), undefined);
  });
});
