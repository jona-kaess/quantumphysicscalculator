(() => {
    "use strict";

    const workerUrl = new URL("scipy-worker.js", document.currentScript.src);
    const get = name => document.getElementById("scipy-" + name);
    const code = get("code");
    const output = get("output");
    const status = get("status");
    const run = get("run");
    const stop = get("stop");
    const reset = get("reset");
    const search = get("search");
    const functions = get("functions");
    const docs = get("docs");
    let worker;
    let catalog = [];
    let selectedName;
    let pendingCode;

    function showOutput(value, error = false) {
        output.textContent = value;
        output.classList.toggle("scipy-error", error);
    }

    function setBusy(busy) {
        run.disabled = busy;
        stop.disabled = !busy;
    }

    function endSession(message) {
        worker?.terminate();
        worker = undefined;
        pendingCode = undefined;
        selectedName = undefined;
        catalog = [];
        search.disabled = true;
        functions.replaceChildren();
        docs.hidden = true;
        reset.disabled = true;
        get("version").textContent = "Python workspace";
        get("count").textContent = "Run code to load the catalog and built-in documentation.";
        status.textContent = message;
        setBusy(false);
    }

    function renderCatalog() {
        const query = search.value.trim().toLowerCase();
        const matches = catalog.filter(({ name, summary }) =>
            name.toLowerCase().includes(query) || summary.toLowerCase().includes(query));
        get("count").textContent = query
            ? `${matches.length} of ${catalog.length} functions`
            : `${catalog.length} functions`;
        functions.replaceChildren(...matches.map(({ name, summary }) => {
            const item = document.createElement("li");
            const button = document.createElement("button");
            const label = document.createElement("code");
            const description = document.createElement("span");
            label.textContent = name;
            description.textContent = summary;
            button.type = "button";
            button.append(label, description);
            button.addEventListener("click", () => {
                selectedName = name;
                get("function-name").textContent = name;
                get("documentation").textContent = "Loading documentation…";
                docs.hidden = false;
                get("function-name").scrollIntoView({ block: "nearest" });
                worker.postMessage({ type: "docs", name });
            });
            item.append(button);
            return item;
        }));
    }

    function sendCode(source) {
        status.textContent = "Running…";
        worker.postMessage({ type: "run", source });
    }

    function handleMessage({ data }) {
        switch (data.type) {
            case "ready":
                catalog = data.catalog;
                get("version").textContent = `SciPy ${data.version}`;
                search.disabled = false;
                renderCatalog();
                sendCode(pendingCode);
                pendingCode = undefined;
                break;
            case "result":
                showOutput(data.output || "No output.");
                status.textContent = "Ready";
                setBusy(false);
                break;
            case "docs":
                if (data.name === selectedName) get("documentation").textContent = data.documentation;
                break;
            case "error":
                if (data.operation === "docs") {
                    get("documentation").textContent = data.message;
                } else if (data.operation === "init") {
                    endSession("Could not load SciPy. Try again when online.");
                    showOutput(data.message, true);
                } else {
                    showOutput(data.output + data.message, true);
                    status.textContent = "Python error";
                    setBusy(false);
                }
                break;
        }
    }

    function startRun() {
        if (run.disabled || !code.value.trim()) return;
        setBusy(true);
        showOutput("");
        if (worker) {
            sendCode(code.value);
            return;
        }
        status.textContent = "Loading SciPy…";
        pendingCode = code.value;
        reset.disabled = false;
        try {
            worker = new Worker(workerUrl, { type: "module" });
            worker.addEventListener("message", handleMessage);
            worker.addEventListener("error", event => {
                endSession("The SciPy session stopped. Run again to restart.");
                showOutput(event.message, true);
            });
            worker.postMessage({ type: "init" });
        } catch (error) {
            endSession("Could not start the SciPy workspace.");
            showOutput(error.message, true);
        }
    }

    run.addEventListener("click", startRun);
    document.addEventListener("keydown", event => {
        if (event.key === "Enter" && (event.ctrlKey || event.metaKey)) {
            event.preventDefault();
            startRun();
        }
    });
    stop.addEventListener("click", () => endSession("Stopped. Run again to start a new Python session."));
    reset.addEventListener("click", () => {
        endSession("Session reset. Run again to start a new Python session.");
        showOutput("");
    });
    search.addEventListener("input", renderCatalog);
    get("insert").addEventListener("click", () => {
        const start = code.selectionStart;
        code.setRangeText(`${selectedName}()`, start, code.selectionEnd, "end");
        const argumentPosition = start + selectedName.length + 1;
        code.setSelectionRange(argumentPosition, argumentPosition);
        code.focus();
        code.scrollIntoView({ block: "nearest" });
    });
    get("examples").addEventListener("click", event => {
        const example = event.target.closest("button");
        if (example) {
            code.value = example.dataset.code;
            code.focus();
        }
    });
})();
