// Real browser regression checks. Start Chrome with --remote-debugging-port=9333
// or set CDP_PORT=9222 for Android Chrome forwarded through adb.
import assert from 'node:assert/strict';
import {writeFile} from 'node:fs/promises';
const port=process.env.CDP_PORT || '9333',origin=process.env.CALCULATOR_TEST_URL || 'http://localhost:5000/';
const tabs=await(await fetch(`http://127.0.0.1:${port}/json/list`)).json();
const tab=tabs.filter(t=>t.type==='page'&&t.url.startsWith(origin)).sort((a,b)=>Number(b.id)-Number(a.id))[0];
assert.ok(tab,'Open the local calculator in the test browser.');
const socket=new WebSocket(tab.webSocketDebuggerUrl);await new Promise((resolve,reject)=>{socket.onopen=resolve;socket.onerror=reject;});
let touchTyping=false;
let id=0;const pending=new Map(),errors=[];
socket.onmessage=({data})=>{const m=JSON.parse(data);if(m.id){const p=pending.get(m.id);if(p){pending.delete(m.id);m.error?p.reject(Error(m.error.message)):p.resolve(m.result);}}else if(m.method==='Runtime.exceptionThrown')errors.push(m.params.exceptionDetails.exception?.description||m.params.exceptionDetails.text);};
const call=(method,params={})=>new Promise((resolve,reject)=>{const n=++id;pending.set(n,{resolve,reject});socket.send(JSON.stringify({id:n,method,params}));setTimeout(()=>{if(pending.delete(n))reject(Error('Timeout: '+method));},30000).unref();});
const evaluate=async expression=>{const r=await call('Runtime.evaluate',{expression,awaitPromise:true,returnByValue:true});if(r.exceptionDetails)throw Error(JSON.stringify(r.exceptionDetails));return r.result.value;};
const pause=ms=>new Promise(r=>setTimeout(r,ms));
async function ready() {const deadline=Date.now()+15000;while(!await evaluate("document.readyState==='complete' && window.PhysicsMath && !document.getElementById('math-expression').hidden")){if(Date.now()>deadline)throw Error('Calculator did not initialize');await pause(100);}await pause(120);}

const state=()=>evaluate(`({value:document.getElementById('expression').value,latex:document.getElementById('math-expression').value,error:document.getElementById('calculator-error').textContent,result:document.getElementById('mobile-result-value').textContent.replace(/\\s/g,''),incomplete:document.getElementById('math-expression').dataset.incomplete})`);
async function key(key,code,text=key) {
    await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,text,unmodifiedText:text});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key,code});
    await pause(35);
}
async function history(redo=false,code='KeyZ') {
    const key=redo?'Z':'z',modifiers=redo?10:2;
    await call('Input.dispatchKeyEvent',{type:'keyDown',key,code,modifiers,windowsVirtualKeyCode:90});
    await call('Input.dispatchKeyEvent',{type:'keyUp',key,code,modifiers,windowsVirtualKeyCode:90});
    await pause(100);
}
async function type(text) {
    assert.equal(await evaluate("document.getElementById('math-expression').hasFocus()"),true,'Editor must hold keyboard focus before typing');
    for(const char of text) {
        const code=/[a-z]/i.test(char)?'Key'+char.toUpperCase():/\d/.test(char)?'Digit'+char:char===' '?'Space':char==='/'?'Slash':char==='*'?'Digit8':char===','?'Comma':char==='.'?'Period':undefined;
        if(touchTyping && !['*','/',';',','].includes(char)) {await call('Input.insertText',{text:char});await pause(35);}
        else if(touchTyping && (char===';' || char===','))await tapKeyText(char);
        else await key(char,code);
    }
    await pause(180);
}
async function clear() {await evaluate(`(()=>{const e=document.getElementById('expression');e.value='';e.dispatchEvent(new Event('input',{bubbles:true}));const mf=document.getElementById('math-expression');mf.focus();mf.position=mf.lastOffset;})()`);await pause(250);await click('#math-expression');await pause(120);}
async function click(selector) {
    const r=await evaluate(`(()=>{const e=document.querySelector(${JSON.stringify(selector)});e.scrollIntoView({block:'nearest'});const r=e.getBoundingClientRect();return {x:r.x+r.width/2,y:r.y+r.height/2};})()`);
    if(touchTyping) {await call('Input.dispatchTouchEvent',{type:'touchStart',touchPoints:[r]});await call('Input.dispatchTouchEvent',{type:'touchEnd',touchPoints:[]});}
    else {await call('Input.dispatchMouseEvent',{type:'mousePressed',button:'left',clickCount:1,...r});await call('Input.dispatchMouseEvent',{type:'mouseReleased',button:'left',clickCount:1,...r});}
    await pause(180);
}
async function tapKeyText(text) {
    const selector=await evaluate(`(()=>{const keys=[...document.querySelectorAll('.MLK__layer.is-visible .MLK__row > div')];const key=keys.find(e=>e.innerText.trim()===${JSON.stringify(text)});if(!key)throw Error('Missing key: '+${JSON.stringify(text)});return '#'+key.id;})()`);
    await click(selector);
}
async function checkNumericSeparators(decimal) {
    const labels=await evaluate("[...document.querySelectorAll('.MLK__layer.is-visible .MLK__row > div')].map(key=>key.innerText.trim())");
    assert.deepEqual(labels.filter(label=>['.',',',';'].includes(label)),[decimal,';']);
}
async function checkAlphabeticKeys(decimal,shifted) {
    const layout=await evaluate(`(()=>{
        const rows=[...document.querySelectorAll('.MLK__layer.is-visible .MLK__row')];
        const keys=rows.flatMap(row=>[...row.children]);
        const icons=keys.map(key=>key.querySelector(':scope > svg')).filter(Boolean);
        const center=e=>{const r=e.getBoundingClientRect();return [r.x+r.width/2,r.y+r.height/2];};
        return {
            labels:keys.map(key=>key.innerText.trim()),
            fits:keys.every(key=>{const r=key.getBoundingClientRect();return r.left>=-1 && r.right<=visualViewport.width+1;}),
            centered:icons.length===4 && icons.every(icon=>center(icon).every((n,i)=>Math.abs(n-center(icon.parentElement)[i])<1)),
            height:PhysicsMath.keyboardHeight()
        };
    })()`);
    assert.equal(layout.labels.length,47);
    assert.ok(layout.fits,'All abc keys fit the viewport');
    assert.ok(layout.centered,'Shift, delete and arrow icons centered in their keys');
    assert.deepEqual(layout.labels.filter(label=>label==='.' || label===','),[decimal]);
    if(shifted) {
        for(const label of ['!','%',';','eq','(',')','⇥'])assert.ok(layout.labels.includes(label),'Missing '+label);
    } else assert.ok(!layout.labels.some(label=>/[∑±≠;]/.test(label)));
    return layout.height;
}
async function screenshot(name) {const r=await call('Page.captureScreenshot',{format:'png'});await writeFile('/tmp/calculator-'+name+'.png',Buffer.from(r.data,'base64'));}
async function geometry(label) {
    const failures=await evaluate(`(()=>{const v=visualViewport,bottom=v.offsetTop+v.height-(PhysicsMath.keyboardHeight()||0),bad=[];for(const selector of ['#math-expression','#mobile-result','#autocomplete-list:not([hidden])','#settings-button']){const e=document.querySelector(selector);if(!e || e.hidden || !e.getBoundingClientRect().height)continue;const r=e.getBoundingClientRect();if(r.top<v.offsetTop-1 || r.bottom>bottom+1 || r.right>v.width+1 || r.left<0)bad.push({selector,rect:r.toJSON(),bottom});}return bad;})()`);
    assert.deepEqual(failures,[],label+' layout');
}
await call('Page.bringToFront');await call('Runtime.enable');await call('Page.enable');
const variablesKey='physics-calculator-variables-v1';
let savedSettings,savedCalculations,savedVariables;
try {
    await call('Page.navigate',{url:origin+'?feedback-test='+Date.now()});await ready();
    savedSettings=await evaluate("localStorage.getItem('physics-calculator-settings-v1')");
    savedCalculations=await evaluate("localStorage.getItem('physics-calculator-saved-v1')");
    savedVariables=await evaluate(`localStorage.getItem(${JSON.stringify(variablesKey)})`);
    await evaluate("localStorage.removeItem('physics-calculator-settings-v1')");await call('Page.reload',{ignoreCache:true});await ready();
    const formats=port!=='9333'?[['phone',null,null,true]]:[['laptop',1440,900,false],['tablet',820,1180,true],['tablet-landscape',1180,820,true],['phone-small',320,740,true]];
    for(const [name,width,height,touch] of formats.filter(([name])=>!process.env.TEST_FORMATS || process.env.TEST_FORMATS.split(',').includes(name))) {
        touchTyping=touch;
        if(width) {await call('Emulation.setDeviceMetricsOverride',{width,height,deviceScaleFactor:1,mobile:touch});await call('Emulation.setTouchEmulationEnabled',{enabled:touch,maxTouchPoints:touch?5:1});}
        await call('Page.reload',{ignoreCache:true});await ready();
        assert.ok(await evaluate("document.getElementById('undo-expression').disabled && document.getElementById('redo-expression').disabled"));
        await type('2+3'); // No tap, click or programmatic focus after load.
        assert.equal((await state()).result,'5',name+' expression focused on startup');
        console.log('PASS '+name+' typing works immediately on startup');
        await evaluate(`localStorage.removeItem(${JSON.stringify(variablesKey)})`);
        await call('Page.reload',{ignoreCache:true}); await ready();
        if(touch) {
            await clear(); await type('a');
            await click('.MLK__layer.is-visible .MLK__toolbar [data-layer]');
            await tapKeyText('=');
            await type('1K');
        } else await type('a = 1K');
        assert.equal((await state()).result,'1K');
        assert.equal(await evaluate(`localStorage.getItem(${JSON.stringify(variablesKey)})`),null);
        if(touch) {
            const saveVisible=await evaluate("document.getElementById('save-calculation').getClientRects().length>0");
            await click(saveVisible?'#save-calculation':'#finish-editing');
        } else await key('Enter','Enter','');
        assert.equal((await state()).value,'a');
        await call('Page.reload',{ignoreCache:true}); await ready();
        await type('2*a');
        const variableResult=await state();
        assert.equal(variableResult.result,'2K');
        assert.match(variableResult.latex,/#b9da84/);
        console.log('PASS '+name+' persistent variable assignment and highlighting');
        await clear();await type('hbar 5');let s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.match(s.value,/hbar\s+5/);assert.match(s.latex,/qpcC/);
        console.log('PASS '+name+' typed hbar followed by number');
        for(const expression of ['1 T','1T','1GHz']) {await clear();await type(expression);s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.match(s.latex,/qpcU/,'Typed units use the same math symbols as suggestions');}
        for(const symbol of ['hbar','k_B','mu_B','epsilon_0','F_const','GHz','muV','mL','ohm','degC']) {
            await clear();await type(symbol);s=await state();
            if(symbol==='degC')assert.match(s.error,/numerical value/);else assert.equal(s.error,'',JSON.stringify(s));
            const kind=await evaluate(`Object.hasOwn(PhysicsEngine.constants,${JSON.stringify(symbol)})?'C':'U'`);
            const expected=await evaluate(`PhysicsMath.symbolLatex(${JSON.stringify(symbol)},'${kind}').trim()`);
            assert.equal(s.latex.trim(),expected,name+' directly typed '+symbol);
        }
        if(touch)await checkNumericSeparators('.');
        for(const [expression,value] of [['sin(0)',0],['sinh(0)',0],['sqrt(9)',3],['sqrt(sqrt(16))',2],['pow(2;3)',8],['frac(1;2)',0.5],['cos(pi)',-1]]) {
            await clear();await type(expression);s=await state();assert.equal(s.error,'',JSON.stringify(s));
            assert.equal(await evaluate('PhysicsEngine.evaluate(document.getElementById("expression").value).value'),value,name+' typed '+expression);
            assert.ok(s.latex.includes('\\sqrt') || s.latex.includes('\\operatorname'),s.latex);
            if(expression.startsWith('sin'))assert.match(s.latex,/#efc18d/);
        }
        console.log('PASS '+name+' direct symbols, SI prefixes and nested functions');
        for(const symbol of ['hbar','GHz','5 GHz','k_B','a','2a']) {
            for(const mode of touch?['slash','button']:['slash']) {
                await clear();await type(symbol);
                if(mode==='button')await click('.qpc-fraction-key');else await type('/');
                s=await state();assert.equal(s.incomplete,'true',name+' selected denominator '+JSON.stringify(s));
                assert.match(s.value,/^frac\(.+;\)$/,JSON.stringify(s));
                await type('2');s=await state();assert.equal(s.error,'',JSON.stringify(s));
                const result=await evaluate(`(()=>{
                    const variables=JSON.parse(localStorage.getItem(${JSON.stringify(variablesKey)}));
                    const actual=PhysicsEngine.evaluate(document.getElementById('expression').value,'rad',variables);
                    const expected=PhysicsEngine.evaluate(${JSON.stringify('('+symbol+')/2')},'rad',variables);
                    return {value:actual.value,expected:expected.value,dim:actual.dim,expectedDim:expected.dim};
                })()`);
                assert.equal(result.value,result.expected,name+' '+mode+' '+symbol+' denominator');assert.deepEqual(result.dim,result.expectedDim);
            }
        }
        for(const [text,left,expected] of [
            ['45+6','4','frac(4;5)+6'],['4hbar3s','4hbar','frac(4hbar;3s)'],
            ['4s3hbar','4s','frac(4s;3hbar)'],['4a 3a','4a','frac(4a;3a)']
        ]) {
            for(const mode of touch?['slash','button']:['slash']) {
                await clear();await type(text);
                const placed=await evaluate(`(()=>{const field=document.getElementById('math-expression');
                    for(let offset=0;offset<=field.lastOffset;offset++) {
                        if(field.getElementInfo(offset).depth!==0)continue;
                        if(PhysicsMath.fromLatex(field.getValue(0,offset,'latex')).replace(/\\s/g,'')===${JSON.stringify(left)}) {
                            field.position=offset;return true;
                        }
                    }
                    return false;})()`);
                assert.ok(placed,name+' cursor between factors of '+text);
                if(mode==='button')await click('.qpc-fraction-key');else await type('/');
                s=await state();
                assert.equal(s.value.replace(/\s/g,''),expected,JSON.stringify(s));
                assert.equal(s.error,'');
                assert.ok(await evaluate("(()=>{const f=document.getElementById('math-expression');return f.getElementInfo(f.position).depth>0;})()"));
            }
        }
        console.log('PASS '+name+' fraction insertion captures both sides of the caret');
        await clear();await type('GHz');const direct=(await state()).latex;
        const option=await evaluate("[...document.querySelectorAll('.autocomplete-option')].find(e=>!e.hidden&&e.querySelector('strong').textContent==='GHz')?.id");
        assert.ok(option,'Exact GHz suggestion stays available');await click('#'+option);
        assert.equal((await state()).latex,direct,name+' typed and selected unit render identically');
        if(touch)await click('.qpc-fraction-key');else await type('/');
        await type('2');assert.equal(await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value"),5e8);
        for(const [expression,value] of [['2+12/2',8],['2*12/2',12],['sin(0/2)',0]]) {
            await clear();await type(expression);s=await state();assert.equal(s.error,'',JSON.stringify(s));
            assert.equal(await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value"),value,name+' numerator grouping '+expression);
        }
        const long=Array(16).fill('1GHz').join('+')+'/2';await clear();await type(long);s=await state();assert.equal(s.error,'',JSON.stringify(s));
        assert.equal(await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value"),15.5e9);
        console.log('PASS '+name+' numerator capture, denominator caret, selected symbols and long expressions');

        await clear();await type('12/');
        await history(false,'KeyY'); // The Z key on a German QWERTZ layout.
        assert.equal((await state()).value,'12');
        await history(true,'KeyY');assert.equal((await state()).incomplete,'true');
        await type('4');assert.equal((await state()).result,'3');
        await history();assert.equal((await state()).incomplete,'true');
        await type('3');await history(true);assert.equal((await state()).result,'4');
        await clear();await type('hbar');const normalized=(await state()).latex;
        await history();assert.notEqual((await state()).value,'hbar');
        await history(true);assert.equal((await state()).latex,normalized);
        await click('#clear-expression');assert.equal((await state()).value,'');
        await click('#undo-expression');assert.equal((await state()).latex,normalized);
        await click('#redo-expression');assert.equal((await state()).value,'');
        assert.ok(await evaluate("document.getElementById('redo-expression').disabled"));
        console.log('PASS '+name+' undo/redo shortcuts and buttons, QWERTZ, fractions and clear');

        await evaluate(`(()=>{const input=document.getElementById('expression');
            input.value='2 cm^-3 eq (cm)^((-3))';
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await click('#save-calculation');await click('#clear-expression');
        await click('#saved-button');await click('#saved-list .saved-restore');
        s=await state();assert.match(s.latex,/\^\{-3\}/);assert.doesNotMatch(s.latex,/\\left/);
        await click('#clear-expression');await click('#saved-button');await click('#saved-list [aria-label^="Use result"]');
        s=await state();assert.match(s.latex,/\^\{-3\}/);assert.doesNotMatch(s.latex,/\\left/);
        assert.ok(Math.abs(await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value")-2e6)<1e-8);
        await history();assert.equal((await state()).value,'');
        await history(true);assert.equal((await state()).latex,s.latex);
        console.log('PASS '+name+' legacy saved term restore, insertion and undo/redo');

        await evaluate(`(()=>{const input=document.getElementById('expression');
            input.value=Array(20).fill('frac(12+3,4) m').join(' + ');
            input.dispatchEvent(new Event('input',{bubbles:true}));})()`);
        await pause(200);
        const lines=await evaluate(`(()=>{const root=document.getElementById('math-expression').shadowRoot;
            const chunks=[...root.querySelectorAll('.qpc-math-chunk')];
            const content=root.querySelector('[part=content]');
            return {chunks:chunks.length,rows:new Set(chunks.map(el=>Math.round(el.getBoundingClientRect().top))).size,
                intact:chunks.every((el,i)=>el.querySelectorAll('.ML__mfrac').length===1 && (i===0 || el.textContent.startsWith('+'))),
                fits:content.scrollWidth<=content.clientWidth+1};
        })()`);
        assert.equal(lines.chunks,20);assert.ok(lines.rows>1);assert.ok(lines.intact);assert.ok(lines.fits);
        console.log('PASS '+name+' wraps at operators and keeps fractions and units together');

        await clear();await type('12/');s=await state();assert.match(s.value,/^frac\(12;\)$/);await type('4');s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(s.result,'3');
        await clear();await type('2*3');s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(s.result,'6');
        await clear();
        await evaluate(`(()=>{const input=document.getElementById('expression');
            input.value='5E10 cm^-2 * 40 * 40 nm^2';
            input.dispatchEvent(new Event('input',{bubbles:true}));
            const field=document.getElementById('math-expression');field.position=field.lastOffset;})()`);
        await type('345');
        s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(s.result,'276');
        console.log('PASS '+name+' baseline digits stay out of the exponent');
        await clear();await type('gamma_e eq GHz/T');s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(s.incomplete,'false',JSON.stringify(s));assert.match(s.latex,/qpcC/);assert.ok(s.result,JSON.stringify(s));assert.ok(Number.isFinite(await evaluate(`PhysicsEngine.requestedConversion(PhysicsEngine.evaluate('gamma_e'),'frac(GHz,T)').value`)));assert.match(s.value,/eq/);
        console.log('PASS '+name+' fraction navigation, multiplication and composite unit conversion');
        for(const [expression,value] of [['1m=cm','100cm'],['log(8;2)','3'],['erf(1)','0.842700793'],['binom(200;2)','19900'],['|-1|','1']]) {
            await clear();await type(expression);
            s=await state();assert.equal(s.error,'',JSON.stringify(s));
            assert.equal(s.result,value,name+' '+expression);
        }
        for(const [expression,expected] of [
            ['gamma(5)',24], ['J0(0)',1], ['normcdf(1)',0.84134474606854], ['log_ndtr(-3)',-6.60772622151035]
        ]) {
            await clear(); await type(expression);
            s=await state();
            assert.equal(s.error,'',JSON.stringify(s));
            assert.match(s.latex,/operatorname/);
            const value=await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value");
            assert.ok(Math.abs(value-expected)<1e-10,name+' '+expression);
        }
        console.log('PASS '+name+' conversion alias and scientific functions');
        if(touch) {
            await clear();await type('1m');
            await click('.MLK__layer.is-visible .MLK__toolbar [data-layer]');
            const abcHeight=await checkAlphabeticKeys('.',false);
            assert.ok(await evaluate("[...document.querySelectorAll('.MLK__layer.is-visible .MLK__shift')].every(label=>getComputedStyle(label).display==='none')"),name+' alternate Shift labels are hidden');
            await tapKeyText('=');
            assert.ok(await evaluate("!document.getElementById('autocomplete-list').hidden"),'The conversion key offers target units');
            await tapKeyText('c');await tapKeyText('m');
            s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(s.result,'100cm');
            assert.equal((s.latex.match(/\\qpcU/g)||[]).length,2,'Both units normalize with the = alias');
            await screenshot(name+'-alphabetic');
            await click('#clear-expression');
            for(const char of '|−1|')await tapKeyText(char);
            assert.equal((await state()).result,'1',name+' absolute-value key');
            await click('#clear-expression');await tapKeyText('1');
            const shift=await evaluate("'#'+document.querySelectorAll('.MLK__layer.is-visible .MLK__row')[3].firstElementChild.id");
            await click(shift);
            assert.equal(await checkAlphabeticKeys('.',true),abcHeight);
            await click(shift);await tapKeyText('2');
            assert.equal((await state()).value,'12',name+' second Shift tap cancels instead of locking');
            await click(shift);await click('.MLK__layer.is-visible .warning');
            assert.equal((await state()).value,'',name+' clear all');
            await tapKeyText('5');await click(shift);await tapKeyText('!');
            assert.equal((await state()).result,'120',name+' factorial');
            await click(shift);await tapKeyText('%');
            assert.equal((await state()).result,'1.2',name+' percent');
            await click('#clear-expression');
            for(const char of 'pow(2;3)') {
                if('(;)'.includes(char))await click(shift);
                await tapKeyText(char);
            }
            assert.equal((await state()).result,'8',name+' shifted argument separator');
            assert.match((await state()).latex,/2;3/);
            await click('#clear-expression');await tapKeyText('1');await tapKeyText('m');
            await click(shift);await tapKeyText('eq');await tapKeyText('c');await tapKeyText('m');
            assert.equal((await state()).result,'100cm',name+' explicit conversion on abc');
            await click('#clear-expression');await tapKeyText('1');
            await click(shift);await tapKeyText('O');await tapKeyText('e');
            assert.equal((await state()).value,'1 Oe',name+' Shift types case-sensitive unit names');
            await click('#clear-expression');
            assert.ok(await evaluate(`(()=>{const row=document.querySelectorAll('.MLK__layer.is-visible .MLK__row')[4];
                const space=[...row.children].find(key=>key.innerText.trim()==='␣');
                return space.getBoundingClientRect().width>1.5*row.firstElementChild.getBoundingClientRect().width;
            })()`),name+' wider space bar');
            await click(shift);await tapKeyText('(');await tapKeyText('4');
            await click(shift);await tapKeyText(')');
            assert.equal((await state()).value,'(4)',name+' shifted parentheses');
            await click('#clear-expression');await tapKeyText('4');
            await click(shift);await click('.MLK__layer.is-visible .qpc-fraction-key');await tapKeyText('5');
            assert.equal((await state()).result,'0.8',name+' shifted fraction');
            await click('.MLK__layer.is-visible .MLK__toolbar [data-layer]');
        }
        if(touch)assert.equal(await evaluate('mathVirtualKeyboard.visible'),true,name+' touch keyboard');
        await geometry(name);await screenshot(name+'-feedback');
        await click('#settings-button');await evaluate("(()=>{const e=document.getElementById('setting-keyboardLayout');e.value='qwertz';e.dispatchEvent(new Event('change',{bubbles:true}));})()");
        assert.equal(await evaluate('mathVirtualKeyboard.alphabeticLayout'),'qwertz');
        for(const [setting,value] of [['decimalSeparator',','],['resultFormat','scientific'],['precision','6'],['unitPrefixes','false']])await evaluate(`(()=>{const e=document.getElementById('setting-${setting}');e.value=${JSON.stringify(value)};e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
        await screenshot(name+'-settings');await click('#settings-dialog [data-close-dialog]');
        await clear();
        if(touch) {for(const char of '1,25*2') {if(char===',')await click('.qpc-decimal-key');else if(char==='*')await click('.qpc-multiply-key');else await tapKeyText(char);}}
        else await type('1,25*2');
        s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.match(s.result,/2,5.*10/);assert.match(s.latex,/\{,\}/);
        const decimalKey=await evaluate("mathVirtualKeyboard.normalizedLayouts[1].layers[0].rows.flat().filter(key=>key.command==='insertDecimalSeparator').map(key=>key.label)");
        assert.deepEqual(decimalKey,[',']);
        if(touch)await checkNumericSeparators(',');
        await clear();await type('pow(1,5;2)');
        s=await state();assert.equal(s.value,'pow(1.5;2)');assert.match(s.latex,/\{,\}.*;/);
        assert.equal(await evaluate("document.getElementById('expression-preview').textContent.replace(/\\s/g,'')"),'pow(1,5;2)');
        assert.match(s.result,/2,25.*10/);
        if(touch) {
            await clear();await click('.MLK__layer.is-visible .MLK__toolbar [data-layer]');
            const height=await checkAlphabeticKeys(',',false);
            await tapKeyText('1');await click('.MLK__layer.is-visible .shift');
            assert.equal(await checkAlphabeticKeys(',',true),height);
            await tapKeyText(',');await tapKeyText('5');
            assert.equal((await state()).value,'1.5',name+' shifted decimal comma');
            await click('.MLK__layer.is-visible .MLK__toolbar [data-layer]');
        }
        if(name==='laptop') {
            for(const layout of ['azerty','qwerty','dvorak','qwertz']) {
                await click('#settings-button');await evaluate(`(()=>{const e=document.getElementById('setting-keyboardLayout');e.value='${layout}';e.dispatchEvent(new Event('change',{bubbles:true}));})()`);
                await click('#settings-dialog [data-close-dialog]');assert.equal(await evaluate('mathVirtualKeyboard.alphabeticLayout'),layout);
            }
            console.log('PASS configurable keyboard layouts');
        }
        if(touch) {
            await clear();await click('.qpc-fraction-key');await tapKeyText('1');
            await click('#settings-button');await evaluate("document.getElementById('setting-precision').dispatchEvent(new Event('change',{bubbles:true}))");await click('#settings-dialog [data-close-dialog]');
            s=await state();assert.match(s.latex,/\\frac/);assert.equal(s.incomplete,'true','Settings retain an unfinished fraction');
            await click('#math-expression');await pause(220);await click('.qpc-next-key');await tapKeyText('2');s=await state();assert.equal(s.error,'',JSON.stringify(s));assert.equal(await evaluate("PhysicsEngine.evaluate(document.getElementById('expression').value).value"),0.5);
        }
        const prefs=await evaluate("JSON.parse(localStorage.getItem('physics-calculator-settings-v1'))");assert.equal(prefs.decimalSeparator,',');assert.equal(prefs.resultFormat,'scientific');assert.equal(prefs.precision,6);
        await click('#settings-button');await click('#settings-reset');await click('#settings-dialog [data-close-dialog]');
        await call('Page.reload');await ready();
        await clear();await type('hba');await geometry(name+' suggestions');
        const overflow=await evaluate("[...document.querySelectorAll('.autocomplete-option')].filter(e=>!e.hidden).some(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)");assert.equal(overflow,false,name+' suggestion overflow');
        await screenshot(name+'-suggestions');
        await clear();await type('Wien');await geometry(name+' long suggestions');assert.ok(await evaluate("document.querySelectorAll('.autocomplete-option:not([hidden])').length>0"));
        assert.equal(await evaluate("[...document.querySelectorAll('.autocomplete-option')].filter(e=>!e.hidden).some(e=>e.scrollWidth>e.clientWidth+1||e.scrollHeight>e.clientHeight+1)"),false,name+' long suggestion overflow');
        await screenshot(name+'-long-suggestions');console.log('PASS '+name+' settings, decimal comma and suggestions');
    }
    assert.deepEqual(errors,[],'No browser exceptions');
} catch(error) {console.error(error);try {await screenshot('feedback-failure');console.log(await state());} catch {}throw error;}
finally {
    if(savedSettings!==undefined)await evaluate(`(()=>{const value=${JSON.stringify(savedSettings)};if(value===null)localStorage.removeItem('physics-calculator-settings-v1');else localStorage.setItem('physics-calculator-settings-v1',value);})()`);
    if(savedCalculations!==undefined)await evaluate(`(()=>{const value=${JSON.stringify(savedCalculations)};if(value===null)localStorage.removeItem('physics-calculator-saved-v1');else localStorage.setItem('physics-calculator-saved-v1',value);})()`);
    if(savedVariables!==undefined)await evaluate(`(()=>{const key=${JSON.stringify(variablesKey)},value=${JSON.stringify(savedVariables)};if(value===null)localStorage.removeItem(key);else localStorage.setItem(key,value);})()`);
    if(port==='9333'){await call('Emulation.clearDeviceMetricsOverride');await call('Emulation.setTouchEmulationEnabled',{enabled:false});}
    await call('Page.reload');socket.close();
}
console.log('PASS all feedback regressions');
