// Run with Node 22+ and a calculator tab open on a DevTools endpoint.
// For the packaged Android app, disable Wi-Fi and mobile data before launch,
// then set CALCULATOR_TEST_URL to its appassets URL and forward its WebView socket.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';

const port=process.env.CDP_PORT || '9333';
const url=process.env.CALCULATOR_TEST_URL || 'http://localhost:5000/';
const packaged=new URL(url).hostname==='appassets.androidplatform.net';
const tabs=await (await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const tab=tabs.find(target=>target.type==='page' && target.url.startsWith(url));
assert.ok(tab,'Open the calculator in the test browser');
const socket=new WebSocket(tab.webSocketDebuggerUrl);
await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});

let sequence=0;
const pending=new Map(), externalRequests=new Set();
socket.onmessage=({data})=>{
    const message=JSON.parse(data);
    if(message.method==='Network.requestWillBeSent') {
        const requested=new URL(message.params.request.url);
        if(['http:','https:'].includes(requested.protocol) && requested.origin!==new URL(url).origin) {
            externalRequests.add(requested.href);
        }
    }
    const callback=pending.get(message.id);
    if(callback) {
        pending.delete(message.id);
        clearTimeout(callback.timer);
        if(message.error) callback.reject(Error(message.error.message));
        else callback.resolve(message.result);
    }
};
function call(method,params={}) {
    return new Promise((resolve,reject)=>{
        const id=++sequence;
        const timer=setTimeout(()=>{pending.delete(id);reject(Error('Timeout: '+method));},15000);
        pending.set(id,{resolve,reject,timer});
        socket.send(JSON.stringify({id,method,params}));
    });
}
async function evaluate(expression) {
    const response=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});
    assert.ok(!response.exceptionDetails,JSON.stringify(response.exceptionDetails));
    return response.result.value;
}
async function waitFor(expression) {
    const deadline=Date.now()+15000;
    while(!await evaluate(expression)) {
        assert.ok(Date.now()<deadline,'Timed out waiting for '+expression);
        await new Promise(resolve=>setTimeout(resolve,100));
    }
}
async function screenshot(name) {
    if(!process.env.SCREENSHOT_DIR)return;
    const {data}=await call('Page.captureScreenshot',{format:'png'});
    await writeFile(`${process.env.SCREENSHOT_DIR}/${name}.png`,Buffer.from(data,'base64'));
}

try {
    await call('Page.enable');
    await call('Network.enable');
    if(!packaged) {
        await waitFor('Boolean(navigator.serviceWorker?.controller)');
        await call('Network.emulateNetworkConditions',{offline:true,latency:0,downloadThroughput:0,uploadThroughput:0});
    }
    await call('Page.reload',{ignoreCache:true});
    await waitFor("document.readyState==='complete' && document.querySelector('#math-expression')?.hasFocus()");
    await evaluate(`(()=>{
        const input=document.querySelector('#expression');
        input.value='frac(1,2) * 3 km / s^2';
        input.dispatchEvent(new Event('input',{bubbles:true}));
        mathVirtualKeyboard.hide();
    })()`);
    assert.equal(await evaluate("document.querySelector('#calculator-error').textContent"),'');
    assert.match(await evaluate("document.querySelector('#mobile-result-value .ML__latex').textContent"),/^1500/);
    await evaluate("document.fonts.ready.then(()=>true)");
    assert.ok(await evaluate("[...document.fonts].some(font=>font.family==='KaTeX_Main' && font.status==='loaded')"),
        'The offline renderer must load a bundled font');
    if(process.env.SCREENSHOT_DIR && packaged) {
        await evaluate("mathVirtualKeyboard.show()");
        await waitFor("PhysicsMath.keyboardHeight()>0");
        await screenshot('1');
        await evaluate("mathVirtualKeyboard.hide()");
    } else await screenshot('1');

    await evaluate("document.querySelector('#result-details').click()");
    assert.ok(await evaluate("document.querySelector('#details-dialog').open"));
    for(const selector of ['#calculator-result .ML__msubsup','#expression-preview .ML__mfrac']) {
        assert.ok(await evaluate(`Boolean(document.querySelector(${JSON.stringify(selector)}))`),selector);
    }
    await screenshot('2');
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#function-list dt')].map(term=>term.textContent)"),
        ['frac(numerator, denominator)']);
    await evaluate(`(() => {
        const input=document.querySelector('#expression');
        input.value='gamma(5) * sqrt(4 m^2) eq cm';
        input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    assert.equal(await evaluate("document.querySelector('#function-section').hidden"),false);
    assert.deepEqual(await evaluate("[...document.querySelectorAll('#function-list dd')].map(term=>term.textContent)"),
        ['Gamma function','Square root']);
    await evaluate(`(() => {
        const input=document.querySelector('#expression');
        input.value='1 km eq m';
        input.dispatchEvent(new Event('input',{bubbles:true}));
    })()`);
    assert.equal(await evaluate("document.querySelector('#function-section').hidden"),true);
    assert.equal(await evaluate("document.querySelector('#function-list').childElementCount"),0);
    assert.deepEqual([...externalRequests],[],'Rendering formulas must not request external resources');
    console.log('PASS offline startup, math fonts, result, units, formatted expression, and function details');
} finally {
    if(!packaged) await call('Network.emulateNetworkConditions',{offline:false,latency:0,downloadThroughput:-1,uploadThroughput:-1});
    socket.close();
}
