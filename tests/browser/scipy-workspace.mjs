// Run with Node 22+ against an open calculator tab on a DevTools endpoint.
// For Android, forward its WebView socket and set CALCULATOR_TEST_URL to its appassets directory.
import assert from 'node:assert/strict';
import {readFile} from 'node:fs/promises';
import {setTimeout as delay} from 'node:timers/promises';

const port=process.env.CDP_PORT || '9333';
const base=new URL(process.env.CALCULATOR_TEST_URL || 'http://localhost:5000/');
const packaged=base.hostname==='appassets.androidplatform.net';
const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const tab=tabs.find(target=>target.type==='page' && target.url.startsWith(base.href));
assert.ok(tab,'Open the calculator in the test browser');
const socket=new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});

const pending=new Map();
let sequence=0;
socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    pending.get(message.id)?.(message);
};
async function call(method,params={}) {
    const id=++sequence;
    try {
        const reply=await Promise.race([
            new Promise(resolve=>{
                pending.set(id,resolve);
                socket.send(JSON.stringify({id,method,params}));
            }),
            delay(15000,undefined,{ref:false}).then(()=>{throw Error('DevTools timeout: '+method);}),
        ]);
        assert.ok(!reply.error,JSON.stringify(reply.error));
        return reply.result;
    } finally {
        pending.delete(id);
    }
}
async function evaluate(expression) {
    const response=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert.ok(!response.exceptionDetails,JSON.stringify(response.exceptionDetails));
    return response.result.value;
}
async function waitFor(expression,seconds=15) {
    const deadline=Date.now()+seconds*1000;
    while(!await evaluate(expression)) {
        if(Date.now()>=deadline) {
            assert.fail(await evaluate("document.querySelector('#scipy-output')?.textContent") || expression);
        }
        await delay(80);
    }
}
async function click(id) {
    await evaluate(`document.getElementById(${JSON.stringify(id)}).click()`);
}
async function run(source) {
    await evaluate(`document.querySelector('#scipy-code').value=${JSON.stringify(source)}`);
    await click('scipy-run');
    await waitFor("!document.querySelector('#scipy-run').disabled",60);
    return evaluate("document.querySelector('#scipy-output').textContent");
}

try {
    await call('Page.navigate',{url:new URL('index.html',base).href});
    await waitFor("document.readyState==='complete' && Boolean(document.getElementById('math-expression'))");
    if(!packaged) {
        await call('Network.enable');
        await waitFor('Boolean(navigator.serviceWorker.controller)');
        assert.equal(await evaluate("caches.keys().then(keys => keys.some(key => key.startsWith('physics-scipy-')))"),false,
            'The calculator must not load SciPy before use; run this test with a fresh browser profile');
    }
    await click('functions-button');
    assert.equal(await evaluate("document.getElementById('scipy-workspace-link').hidden"),false);
    await click('scipy-workspace-link');
    await waitFor("document.readyState==='complete' && Boolean(document.getElementById('scipy-run'))");
    assert.match(await run('gamma([0.5, 1, 5])'),/array\(\[\s*1\.77245385,\s*1\.\s*,\s*24\./);
    assert.equal(await evaluate("document.querySelector('#scipy-version').textContent"),'SciPy 1.18.0');

    const names=await evaluate("[...document.querySelectorAll('#scipy-functions code')].map(code=>code.textContent)");
    assert.ok(names.includes('sph_harm_y') && names.includes('errstate') && names.includes('jnp_zeros'));
    if(process.env.SCIPY_REFERENCE_FUNCTIONS) {
        const reference=JSON.parse(await readFile(process.env.SCIPY_REFERENCE_FUNCTIONS,'utf8'));
        assert.deepEqual(names,[...new Set(reference)].sort());
    }
    assert.match(await run("all(globals()[name] is getattr(special, name) for name in special.__all__ if callable(getattr(special, name)))"),/^True$/);
    assert.match(await run('lambertw(-1, k=1)'),/-2\.0622\d+\+7\.5886\d+j/);
    assert.equal(await run('print(len(airy(1)))\ncomb(100, 50, exact=True)'), '4\n100891344545564193334812497256');
    assert.equal(await run('x = np.empty((2, 2))\ngamma([[1], [5]], out=x)\nx.tolist()'), '[[1.0, 1.0], [24.0, 24.0]]');
    assert.equal(await run('x.sum()'), 'np.float64(50.0)');
    assert.match(await run("with errstate(domain='raise'):\n    ndtri(-1)"),/SpecialFunctionError/);
    assert.match(await run("with errstate(domain='warn'):\n    ndtri(-1)"),/SpecialFunctionWarning/);
    await evaluate(`(() => {
        const search=document.getElementById('scipy-search');
        search.value='spherical harmonics';
        search.dispatchEvent(new Event('input'));
        [...document.querySelectorAll('#scipy-functions button')]
            .find(button=>button.querySelector('code').textContent==='sph_harm_y').click();
    })()`);
    await waitFor("/sph_harm_y/.test(document.querySelector('#scipy-documentation').textContent)");
    await evaluate("document.querySelector('#scipy-code').value=''");
    await click('scipy-insert');
    assert.equal(await evaluate("document.querySelector('#scipy-code').value"),'sph_harm_y()');
    assert.equal(await evaluate("document.querySelector('#scipy-code').selectionStart"),'sph_harm_y('.length);
    await evaluate("document.querySelector('#scipy-code').value='while True: pass'");
    await click('scipy-run');
    await click('scipy-stop');
    assert.match(await evaluate("document.querySelector('#scipy-status').textContent"),/^Stopped/);
    assert.equal(await run("'x' in globals()"),'False');

    if(!packaged) {
        for(const width of [320,390,1280]) {
            await call('Emulation.setDeviceMetricsOverride',{width,height:800,deviceScaleFactor:1,mobile:false});
            assert.ok(await evaluate('document.body.scrollWidth <= innerWidth'),`${width}px must not overflow`);
        }
        const runtimeFiles=await evaluate(`caches.keys().then(keys=>caches.open(keys.find(key=>key.startsWith('physics-scipy-'))))
            .then(cache=>cache.keys()).then(keys=>keys.map(key=>new URL(key.url).pathname.split('/').pop()))`);
        for(const file of ['pyodide.mjs','pyodide.asm.mjs','pyodide.asm.wasm','pyodide-lock.json','python_stdlib.zip']) {
            assert.ok(runtimeFiles.includes(file),`${file} must be cached after use`);
        }
        assert.equal(runtimeFiles.filter(file=>file.endsWith('.whl')).length,2);
        await call('Network.setCacheDisabled',{cacheDisabled:true});
        await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
        await call('Page.navigate',{url:'about:blank'});
        await waitFor("location.href==='about:blank'");
        await call('Page.navigate',{url:new URL('scipy.html',base).href});
        await waitFor("document.readyState==='complete' && Boolean(document.getElementById('scipy-run'))");
        assert.equal(await run('expit(0)'), 'np.float64(0.5)');
    }
    console.log(`PASS: ${names.length} native SciPy exports, Python evaluation, catalog, interrupts and offline runtime`);
} finally {
    if(!packaged) await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    socket.close();
}
