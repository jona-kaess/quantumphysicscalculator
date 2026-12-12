"use strict";

const runtime = new URL("../vendor/pyodide/314.0.8/", self.location.href);
const outputLimit = 40000;
let python;
let output = "";

function collectOutput(line) {
    if (output.length < outputLimit) output += (line + "\n").slice(0, outputLimit - output.length);
}

async function initialize() {
    const { loadPyodide } = await import(new URL("pyodide.mjs", runtime));
    python = await loadPyodide({ indexURL: runtime.href });
    await python.loadPackage("scipy");
    const catalog = JSON.parse(python.runPython(`
import inspect
import json
import sys
import numpy as np
import scipy
from pyodide.code import eval_code
from scipy import special

exports = {
    name: getattr(special, name)
    for name in sorted(special.__all__)
    if callable(getattr(special, name))
}
workspace = {**exports, "np": np, "scipy": scipy, "special": special}

def describe(name):
    return inspect.getdoc(exports[name]) or "No documentation available."

def summarize(name):
    return next(
        (line for line in describe(name).splitlines() if line and not line.startswith(name + "(")),
        name,
    )

def execute(source):
    try:
        result = eval_code(source, globals=workspace)
        return "" if result is None else repr(result)
    finally:
        sys.stdout.flush()
        sys.stderr.flush()

json.dumps({
    "version": scipy.__version__,
    "catalog": [
        {"name": name, "summary": summarize(name)}
        for name in exports
    ],
})
`));
    python.setStdout({ batched: collectOutput });
    python.setStderr({ batched: collectOutput });
    self.postMessage({ type: "ready", ...catalog });
}

async function handleMessage({ data }) {
    if (data.type === "init") {
        await initialize();
    } else if (data.type === "run") {
        output = "";
        python.globals.set("source", data.source);
        const value = python.runPython("execute(source)");
        const result = output + value;
        self.postMessage({
            type: "result",
            output: result.length < outputLimit ? result : result.slice(0, outputLimit) + "\n… output truncated",
        });
    } else if (data.type === "docs") {
        python.globals.set("name", data.name);
        self.postMessage({ type: "docs", name: data.name, documentation: python.runPython("describe(name)") });
    }
}

self.addEventListener("message", event => {
    handleMessage(event).catch(error => {
        self.postMessage({
            type: "error",
            operation: event.data.type,
            message: error.message,
            output: event.data.type === "run" ? output : "",
        });
    });
});
