(() => {
    const engine=PhysicsEngine, $=id=>document.getElementById(id), input=$('expression');
    let mathEditor=null;
    let menuMode='', start=0, end=0, resultChoices=[], selectedUnit='', manualUnit=false, suggestions=[], suggestionIndex=0, completionRange=null, suggestionPage=0, suggestionPointerActive=false;
    let currentLatex='', currentResult=null, currentUsed=[], currentConversion=null, currentInputPrefixes=[];
    const savedKey='physics-calculator-saved-v1';
    const readStorage=(key,fallback)=>{try{return JSON.parse(localStorage.getItem(key))??fallback;}catch{return fallback;}};
    const writeStorage=(key,value)=>{try{localStorage.setItem(key,JSON.stringify(value));return true;}catch{return false;}};
    const variablesKey='physics-calculator-variables-v1';
    function readVariables() {
        const saved=readStorage(variablesKey,{});
        return Object.fromEntries(Object.entries(saved && typeof saved==='object'?saved:{}).filter(([name,value])=>
            engine.isVariableName(name) && Number.isFinite(value?.value) && Number.isFinite(value.imag)
                && Array.isArray(value.dim) && value.dim.length===7 && value.dim.every(Number.isFinite)
        ));
    }
    let variables=readVariables(), currentAssignment=null, currentExpression='';
    window.addEventListener('storage',event=>{
        if(event.key!==variablesKey && event.key!==null) return;
        variables=readVariables();
        update();
        renderSaved();
    });
    const settingsKey='physics-calculator-settings-v1';
    let preferences=CalculatorSettings.normalize(readStorage(settingsKey,{}));
    $('angle-mode').value=preferences.angleMode==='deg'?'1':'0';
    const fmt=x=>CalculatorSettings.format(x,preferences);
    const mathNumber=x=>String(x).replace(',', '{,}').replace(/[eE]([+-]?\d+)/,(_,power)=>`\\times 10^{${Number(power)}}`);
    const scaledChoice=choice=>preferences.unitPrefixes?engine.scaledChoice(choice):{value:choice.value,imag:choice.imag||0,label:choice.label,power:0,prefix:''};
    function complexNumber(real,imag=0) {
        const magnitude=Math.hypot(real,imag); if(magnitude && Math.abs(real)<magnitude*1e-14) real=0; if(magnitude && Math.abs(imag)<magnitude*1e-14) imag=0;
        if(!imag) return mathNumber(fmt(real));
        const term=`${Math.abs(imag)===1?'':mathNumber(fmt(Math.abs(imag)))}i`;
        return real?`${mathNumber(fmt(real))} ${imag<0?'-':'+'} ${term}`:`${imag<0?'-':''}${term}`;
    }
    function mathUnit(unit) {
        if(unit.includes('(')) {try {return engine.formatExpression(unit);} catch { /* Legacy labels retain their textual representation. */ }}
        unit=unit.replaceAll('²','^2').replaceAll('³','^3');
        const symbols={'rad/s':'rad/s','°C':'{}^\\circ C','°F':'{}^\\circ F','Δ°C':'\\Delta{}^\\circ C','Δ°F':'\\Delta{}^\\circ F'};
        const customary=unit.match(/^([A-Za-z_]+)_(US|UK)$/);
        if(customary) return `\\mathrm{${customary[1].replaceAll('_','\\,')}}_{\\mathrm{${customary[2]}}}`;
        if(unit==='ohm') return '\\Omega';
        return symbols[unit] || `\\mathrm{${unit.replaceAll('_','\\_').replace(/([A-Za-z]+)\^0\.5\b/g,'\\sqrt{$1}').replace(/\^(-?\d+(?:\.\d+)?)/g,'^{$1}').replace(/\s+/g,'\\,')}}`;
    }
    function fitLiveResult() {
        const box=$('mobile-result-value');
        box.style.fontSize='';
        const math=box.querySelector('.ML__latex');
        if(!math || $('mobile-result').hidden) return;
        const available=$('mobile-result').clientWidth-32, width=math.getBoundingClientRect().width;
        if(width>available) box.style.fontSize=`${Math.max(12,parseFloat(getComputedStyle(box).fontSize)*available/width)}px`;
    }
    function renderMath(box,tex,fallback) {
        if(window.MathLive?.convertLatexToMarkup) {
            const math=document.createElement('span');
            math.className='ML__container';
            math.setAttribute('role','math');
            const spoken=fallback || MathLive.convertLatexToSpeakableText(tex).replace(/<[^>]*>/g,' ');
            math.setAttribute('aria-label',spoken);
            math.innerHTML=MathLive.convertLatexToMarkup(tex,{defaultMode:'inline-math'});
            box.replaceChildren(math);
        } else box.textContent=fallback || tex;
        if(box.id==='mobile-result-value') requestAnimationFrame(fitLiveResult);
    }
    document.fonts?.addEventListener('loadingdone',fitLiveResult);
    function highlightExpression() {
        const layer=$('expression-highlight');
        layer.replaceChildren();
        for(const part of engine.highlightTokens(input.value,variables)) {
            if(part.type==='plain') layer.append(document.createTextNode(part.text));
            else {const span=document.createElement('span'); span.className=`syntax-${part.type}`; span.textContent=part.text; layer.append(span);}
        }
        layer.scrollLeft=input.scrollLeft;
        layer.scrollTop=input.scrollTop;
    }
    const shell=document.querySelector('.app-shell');
    let viewportBaseline=window.innerHeight, viewportWidth=window.innerWidth;
    function syncViewport() {
        const viewport=window.visualViewport, height=viewport?.height || window.innerHeight;
        if(Math.abs(window.innerWidth-viewportWidth)>80) { viewportBaseline=height; viewportWidth=window.innerWidth; }
        viewportBaseline=Math.max(viewportBaseline,height);
        const mathKeyboardHeight=window.PhysicsMath?.keyboardHeight() || 0;
        const keyboardOpen=viewportBaseline-height>120 || mathKeyboardHeight>0;
        document.documentElement.style.setProperty('--app-height',`${Math.max(70,height-mathKeyboardHeight)}px`);
        document.documentElement.style.setProperty('--app-top',`${viewport?.offsetTop || 0}px`);
        document.body.classList.toggle('keyboard-open',keyboardOpen);
        $('finish-editing').hidden=!keyboardOpen;
        if(!keyboardOpen && !(mathEditor?mathEditor.hasFocus():document.activeElement===input)) hideSuggestions();
        requestAnimationFrame(fitLiveResult);
    }
    window.visualViewport?.addEventListener('resize',syncViewport);
    window.visualViewport?.addEventListener('scroll',syncViewport);
    window.addEventListener('resize',syncViewport);
    function refreshAnswer() {
        const valid=!!currentResult;
        for(const id of ['result-details','save-calculation','copy-latex']) $(id).disabled=!valid;
        $('save-calculation').textContent=currentAssignment?'Set variable':'Save';
        $('finish-editing').textContent=currentAssignment && valid?'Set':'Done';
        const incomplete=mathEditor?.field.dataset.incomplete==='true';
        $('empty-result').textContent=incomplete?'Complete the expression to see its result.':'Your result appears as you type.';
        $('empty-result').hidden=!!input.value.trim() && !incomplete || !!mathEditor?.field.dataset.parseError;
        const degrees=$('angle-mode').value==='1';
        $('angle-label').textContent=degrees?'Deg':'Rad';
        $('angle-toggle').setAttribute('aria-pressed',String(degrees));
        $('angle-toggle').setAttribute('aria-label',`Angle unit: ${degrees?'degrees':'radians'}. Switch to ${degrees?'radians':'degrees'}`);
    }
    function refreshHistory() {
        $('undo-expression').disabled=!mathEditor?.field.canUndo();
        $('redo-expression').disabled=!mathEditor?.field.canRedo();
    }
    function openDialog(id) {
        hideSuggestions();
        // Native dialog focus transfer keeps MathLive's input connection in sync.
        $(id).showModal();
        window.mathVirtualKeyboard?.hide();
    }
    function closeDialogs() {
        document.querySelectorAll('dialog[open]').forEach(dialog=>dialog.close());
    }
    const siLabels=['m','kg','s','A','K','mol','cd'];
    function siUnit(dim) {
        const num=[],den=[]; dim.forEach((x,i)=>{if(x) (x>0?num:den).push(siLabels[i]+(Math.abs(x)===1?'':`^${Math.abs(x)}`));});
        return (num.join(' ')||'1')+(den.length?' / '+den.join(' '):'');
    }
    function showConstants(extra=[]) {
        const used=[...new Set([...currentUsed,...(currentConversion?.constants||[]),...extra])].filter(key=>engine.constants[key]);
        $('constant-section').hidden=!used.length; const list=$('constant-list'); list.replaceChildren();
        used.forEach(key=>{
            const c=engine.constants[key], el=document.createElement('div'), label=document.createElement('span'), math=document.createElement('span'), source=document.createElement('small');
            label.textContent=`${c.name}: `; source.textContent=` — ${c.source}`;
            el.append(label,math,source); list.append(el);
            renderMath(math,`${c.latex} = ${mathNumber(String(c.sourceValue ?? c.value))}${c.unit?`\\,${mathUnit(c.unit)}`:''}`);
        });
    }
    function showFunctions(usedFunctions) {
        const list=$('function-list');
        const entries=usedFunctions.map(name=>{
            const row=document.createElement('div'), term=document.createElement('dt');
            const signature=document.createElement('code'), description=document.createElement('dd');
            signature.className='function-color';
            signature.textContent=engine.functionSignature(name);
            description.textContent=engine.functions[name];
            term.append(signature);
            row.append(term,description);
            return row;
        });
        list.replaceChildren(...entries);
        $('function-section').hidden=!entries.length;
    }
    function showInputPrefixes(resultPrefix=null) {
        const prefixes=[...currentInputPrefixes];
        if(resultPrefix?.symbol && !prefixes.some(p=>p.power===resultPrefix.power && (p.symbol===resultPrefix.symbol || ['u','mu','µ'].includes(p.symbol) && ['u','mu','µ'].includes(resultPrefix.symbol)))) prefixes.push(resultPrefix);
        $('input-prefixes').hidden=!prefixes.length;
        if(prefixes.length) renderMath($('input-prefixes'),prefixes.map(p=>`\\mathrm{${['µ','mu','u'].includes(p.symbol)?'\\mu':p.symbol}}:\\;\\times 10^{${p.power}}`).join(',\\quad '));
        else $('input-prefixes').replaceChildren();
    }
    function showResultChoice() {
        const choice=resultChoices.find(row=>row.key===selectedUnit);
        if(!choice) return;
        const scaled=scaledChoice(choice);
        const unit=engine.units[choice.key.replace(/^eq:/,'')], explicitPrefix=unit?.prefix && engine.units[unit.base] ? {symbol:unit.prefix,power:Math.round(Math.log10(unit.factor/engine.units[unit.base].factor))} : null;
        showInputPrefixes(scaled.prefix?{symbol:scaled.prefix,power:scaled.power}:explicitPrefix);
        const tex=`${complexNumber(scaled.value,scaled.imag)}\\,{\\color{teal}${mathUnit(scaled.label)}}`;
        renderMath($('calculator-result'),tex);
        const equivalent=choice.group==='Energy equivalent';
        renderMath($('mobile-result-value'),tex+(equivalent?'\\,\\text{(equiv.)}':''),`${fmt(scaled.value)}${scaled.imag?` + ${fmt(scaled.imag)}i`:''} ${scaled.label}${equivalent?' (equiv.)':''}`);
        const relation=currentConversion?.via||choice.via;
        $('result-relation').hidden=!relation;
        if(relation) renderMath($('result-relation'),`\\text{via } ${relation}`); else $('result-relation').replaceChildren();
        $('result-prefix').hidden=!scaled.prefix;
        if(scaled.prefix) renderMath($('result-prefix'),`\\mathrm{${scaled.prefix==='µ'?'\\mu':scaled.prefix}}:\\; \\times 10^{${scaled.power}}`); else $('result-prefix').replaceChildren();
        showConstants(choice.constants||[]);
    }
    function filterResultUnits() {
        const exact=$('result-unit-search').value.trim(), query=exact.toLowerCase(), select=$('result-unit'); select.replaceChildren();
        if(exact && currentResult) {
            try {
                const choice=engine.requestedConversion(currentResult,exact,currentExpression);
                if(!choice.convertedResult && !resultChoices.some(row=>row.key===choice.key)) resultChoices.push(choice);
            } catch { /* Search terms need not be complete unit expressions. */ }
        }
        const matches=resultChoices.filter(row=>`${row.key} ${row.label} ${row.group}`.toLowerCase().includes(query));
        matches.forEach(row=>{const option=document.createElement('option'); option.value=row.key; option.textContent=`${row.group==='Energy equivalent'&&!row.key.startsWith('eq:')?row.key:row.label} — ${row.group}`; select.append(option);});
        $('result-unit-empty').hidden=matches.length>0; select.hidden=!matches.length;
        if(matches.some(row=>row.key===selectedUnit)) select.value=selectedUnit;
        const list=$('result-unit-options'); list.replaceChildren();
        matches.forEach(choice=>{
            const button=document.createElement('button'), label=document.createElement('strong'), number=document.createElement('span');
            const scaled=scaledChoice(choice);
            button.type='button'; button.className='unit-choice'; button.dataset.unit=choice.key;
            button.setAttribute('aria-pressed',String(choice.key===selectedUnit));
            label.textContent=choice.group==='Energy equivalent'?`${choice.label} equivalent`:choice.label;
            number.textContent=`${fmt(scaled.value)}${scaled.imag?` + ${fmt(scaled.imag)}i`:''} ${scaled.label}`;
            button.append(label,number);
            button.addEventListener('click',()=>{selectedUnit=choice.key; manualUnit=true; showResultChoice(); filterResultUnits();});
            list.append(button);
        });
    }
    function update() {
        mathEditor?.sync();
        refreshHistory();
        highlightExpression();
        const text=input.value.trim(), panel=$('result-panel');
        currentAssignment=engine.splitAssignment(text);
        $('clear-expression').hidden=!input.value; $('mobile-result').hidden=true;
        if(mathEditor?.field.dataset.incomplete==='true') {currentLatex='';currentResult=null;panel.hidden=true;$('calculator-error').textContent='';refreshAnswer();return;}
        if(mathEditor?.field.dataset.parseError) {currentLatex='';currentResult=null;panel.hidden=true;$('calculator-error').textContent=mathEditor.field.dataset.parseError;refreshAnswer();return;}
        if(!text) { currentLatex=''; currentResult=null; $('calculator-error').textContent=''; $('expression-preview').hidden=true; $('input-prefixes').hidden=true; $('expression-preview').replaceChildren(); panel.hidden=true; refreshAnswer(); return; }
        try {
            const [expression,target]=currentAssignment?[currentAssignment.expression,null]:engine.splitConversion(text);
            currentExpression=expression;
            if(currentAssignment && !expression) throw Error('Enter a value for '+currentAssignment.name+'.');
            const result=engine.evaluate(expression,$('angle-mode').value==='1'?'deg':'rad',variables);
            const requested=target!==null?engine.requestedConversion(result,target,expression):null;
            currentResult=requested?.convertedResult||result; currentUsed=result.used; currentConversion=requested?.sourceFactor?requested:null;
            const definition=currentAssignment?
                `{\\color{${engine.variableColor}}${engine.variableSymbolLatex(currentAssignment.name)}} = `:'';
            currentLatex=definition+result.latex; $('calculator-error').textContent=''; panel.hidden=false; $('expression-preview').hidden=false;
            const preview=currentConversion?(currentConversion.sourceReciprocal?`${currentConversion.sourceFactor}{${result.latex}}`:`${currentConversion.sourceFactor} \\cdot \\left(${result.latex}\\right)`):result.latex;
            renderMath($('expression-preview'),PhysicsMath.decimalLatex(definition+preview,preferences.decimalSeparator));
            showFunctions(result.usedFunctions);
            currentInputPrefixes=result.usedPrefixes; showInputPrefixes();
            $('dimension-tag').textContent=engine.dimensionName(currentResult.dim);
            resultChoices=engine.conversions(currentResult); if(requested) resultChoices.unshift(requested); $('conversion-section').hidden=!resultChoices.length;
            if(manualUnit && selectedUnit.startsWith('eq:') && !resultChoices.some(row=>row.key===selectedUnit)) {
                try {resultChoices.unshift(engine.requestedConversion(currentResult,selectedUnit.slice(3),expression));}
                catch {manualUnit=false;}
            }
            if(requested) selectedUnit=requested.key;
            else if(!manualUnit || !resultChoices.some(row=>row.key===selectedUnit)) selectedUnit=engine.chooseDefault(currentResult,expression,resultChoices);
            if(resultChoices.length) {filterResultUnits(); showResultChoice();}
            else { const unit=siUnit(result.dim), tex=`${complexNumber(result.value,result.imag)}${unit==='1'?'':`\\,${mathUnit(unit)}`}`; renderMath($('calculator-result'),tex); renderMath($('mobile-result-value'),tex,`${fmt(result.value)}${result.imag?` + ${fmt(result.imag)}i`:''}${unit==='1'?'':` ${unit}`}`); $('result-relation').hidden=true; $('result-prefix').hidden=true; showConstants(); }
            $('mobile-result').hidden=false;
            $('temperature-note').hidden=engine.dimensionName(currentResult.dim)!=='temperature';
        } catch(err) {currentResult=null; currentLatex=''; panel.hidden=true; $('calculator-error').textContent=err.message; $('expression-preview').hidden=true; $('input-prefixes').hidden=true; $('expression-preview').replaceChildren();}
        finally {refreshAnswer();}
    }
    function setVariable() {
        if(!currentAssignment || !currentResult) return false;
        const {name,expression}=currentAssignment;
        const next={...readVariables(),[name]:engine.variableValue(currentResult,expression)};
        if(!writeStorage(variablesKey,next)) {
            $('action-status').textContent='Could not save the variable in browser storage.';
            return true;
        }
        variables=next;
        input.value=name;
        manualUnit=false;
        $('result-unit-search').value='';
        update();
        renderSaved();
        hideSuggestions();
        $('action-status').textContent=`Variable ${name} saved.`;
        return true;
    }
    function hideSuggestions() {
        $('autocomplete-list').hidden=true; $('next-suggestions').hidden=true;
        input.setAttribute('aria-expanded','false'); input.removeAttribute('aria-activedescendant'); suggestions=[];
    }
    function acceptSuggestion(index) {
        if(!suggestions[index] || !completionRange) return;
        const item=suggestions[index], value=item.type==='function'?`${item.symbol}()`:item.type==='operator'?`${item.symbol} `:item.symbol;
        if(mathEditor) {mathEditor.insertItem(item,completionRange); hideSuggestions(); manualUnit=false; $('result-unit-search').value=''; update(); return;}
        input.setRangeText(value,completionRange.start,completionRange.end,'end'); if(item.type==='function') input.setSelectionRange(input.selectionStart-1,input.selectionStart-1); hideSuggestions(); input.focus(); manualUnit=false; $('result-unit-search').value=''; update(); if(item.type==='function') $('calculator-error').textContent=''; if(item.type==='operator') showSuggestions();
    }
    function showSuggestions() {
        if(suggestionPointerActive)return;
        if(!(mathEditor?mathEditor.hasFocus():document.activeElement===input) || $('insert-menu').open) return hideSuggestions();
        completionRange=mathEditor?mathEditor.completions():engine.completions(input.value,input.selectionStart,variables);
        suggestions=completionRange.items; suggestionIndex=0; suggestionPage=0;
        const list=$('autocomplete-list'); list.replaceChildren();
        if(!suggestions.length) return hideSuggestions();
        if($('calculator-error').textContent.startsWith('Unknown symbol')) $('calculator-error').textContent='';
        suggestions.forEach((item,index)=>{
            const option=document.createElement('button'), symbol=document.createElement('strong'), description=document.createElement('span');
            option.type='button'; option.id=`completion-${index}`; option.className='autocomplete-option'; option.setAttribute('role','option');
            symbol.className=item.type==='variable'?'variable-color':item.type==='unit'?'unit-color':item.type==='function'||item.type==='operator'?'function-color':'constant-color'; symbol.textContent=item.symbol; description.textContent=item.name;
            option.append(symbol,description);
            option.addEventListener('pointerdown',event=>{if(event.button!==0)return;event.preventDefault();suggestionPointerActive=true;});
            option.addEventListener('click',()=>{suggestionPointerActive=false;acceptSuggestion(index);});
            list.append(option);
        });
        list.hidden=false; input.setAttribute('aria-expanded','true'); markSuggestion();
    }
    function markSuggestion() {
        const options=[...$('autocomplete-list').children];
        suggestionPage=Math.floor(suggestionIndex/2);
        options.forEach((option,index)=>{
            option.setAttribute('aria-selected',String(index===suggestionIndex));
            option.hidden=Math.floor(index/2)!==suggestionPage;
        });
        $('next-suggestions').hidden=suggestions.length<=2;
        $('next-suggestions').setAttribute('aria-label',`Next suggestions, page ${suggestionPage+1} of ${Math.ceil(suggestions.length/2)}`);
        input.setAttribute('aria-activedescendant',`completion-${suggestionIndex}`);
    }
    $('next-suggestions').addEventListener('pointerdown',event=>event.preventDefault());
    document.addEventListener('pointerup',()=>setTimeout(()=>{suggestionPointerActive=false;},0));
    document.addEventListener('pointercancel',()=>{suggestionPointerActive=false;});
    $('next-suggestions').addEventListener('click',()=>{suggestionIndex=((suggestionPage+1)*2)%suggestions.length; markSuggestion();});
    function insert(value) {const isFunction=menuMode==='functions' && Object.hasOwn(engine.functions,value); if(mathEditor) {closeMenu(); mathEditor.insertItem({symbol:value,type:isFunction?'function':menuMode==='units'?'unit':'constant'});hideSuggestions();manualUnit=false;update();return;} const text=isFunction?`${value}()`:value; input.setRangeText(text,start,end,'end'); if(isFunction) input.setSelectionRange(input.selectionStart-1,input.selectionStart-1); closeMenu(); hideSuggestions(); input.focus(); manualUnit=false; $('result-unit-search').value=''; update(); if(isFunction) $('calculator-error').textContent='';}
    function closeMenu() { if($('insert-menu').open) $('insert-menu').close(); for(const id of ['constants-button','units-button','functions-button']) $(id).setAttribute('aria-expanded','false'); }
    function populateMenu() {
        const query=$('menu-search').value.trim(), list=$('menu-items'); list.replaceChildren();
        let data;
        if(menuMode==='constants') {
            data=engine.constantItems();
        } else if(menuMode==='functions') data=[...Object.entries(engine.functions).map(([symbol,name])=>({symbol,name})),{symbol:'i',name:'Imaginary unit'},{symbol:'euler',name:'Euler number'}];
        else data=Object.values(engine.units).filter(u=>!u.prefix && ($('unit-group').value==='Any'||u.group===$('unit-group').value)).map(u=>({symbol:u.symbol,name:u.name}));
        // A typed prefixed symbol still finds its base unit without adding prefixed duplicates.
        const prefixed=menuMode==='units'?Object.values(engine.units).find(u=>u.prefix && u.symbol===query):null;
        const search=prefixed?prefixed.base:query;
        engine.searchItems(data,search).forEach(x=>{const b=document.createElement('button'); b.type='button'; b.className='menu-option'; const sym=document.createElement('strong'),name=document.createElement('span'); sym.className=menuMode==='units'?'unit-color':menuMode==='functions'&&Object.hasOwn(engine.functions,x.symbol)?'function-color':'constant-color'; sym.textContent=x.symbol; name.textContent=x.name; b.append(sym,name); b.addEventListener('click',()=>insert(x.symbol)); list.append(b);});
        if(!list.childElementCount) list.textContent='No matching items.';
    }
    function openMenu(mode) {
        mathEditor?.capture();
        start=input.selectionStart; end=input.selectionEnd; menuMode=mode; hideSuggestions(); $('insert-title').textContent={constants:'Constants',units:'Units',functions:'Functions'}[mode]; openDialog('insert-menu');
        $('constants-button').setAttribute('aria-expanded',String(mode==='constants')); $('units-button').setAttribute('aria-expanded',String(mode==='units'));
        $('functions-button').setAttribute('aria-expanded',String(mode==='functions'));
        $('scipy-workspace-link').hidden=mode!=='functions';
        $('group-label').hidden=mode!=='units'; $('unit-group').hidden=mode!=='units'; $('menu-search').value='';
        if(mode==='units') {const sel=$('unit-group');sel.replaceChildren(); ['Any',...[...new Set(Object.values(engine.units).map(u=>u.group))].sort()].forEach(group=>{const o=document.createElement('option');o.value=group;o.textContent=group;sel.append(o);});}
        populateMenu(); $('menu-search').focus();
    }
    input.addEventListener('input',()=>{ $('result-unit-search').value=''; update(); showSuggestions();});
    $('clear-expression').addEventListener('mousedown',e=>e.preventDefault());
    $('clear-expression').addEventListener('click',()=>{input.value=''; manualUnit=false; $('result-unit-search').value=''; closeMenu(); hideSuggestions(); update(); input.focus();});
    input.addEventListener('scroll',()=>{$('expression-highlight').scrollLeft=input.scrollLeft; $('expression-highlight').scrollTop=input.scrollTop;});
    $('angle-mode').addEventListener('input',()=>{$('angle-label').textContent=$('angle-mode').value==='1'?'Deg':'Rad'; update();});
    input.addEventListener('click',showSuggestions);
    // Keep suggestions in place until a click completes: removing them on blur
    // can move a saved calculation out from under the pointer before click.
    document.addEventListener('click',e=>{if(mathEditor?.hasFocus())return;if(e.target!==input && e.target!==mathEditor?.field && !$('autocomplete-list').contains(e.target) && !e.target.closest('#next-suggestions')) hideSuggestions();});
    input.addEventListener('keydown',e=>{
        if(e.isComposing) return;
        if(e.key==='Enter' && !e.shiftKey && setVariable()) {e.preventDefault();return;}
        if(e.key==='Enter' && !e.shiftKey && $('autocomplete-list').hidden) {e.preventDefault(); input.blur(); return;}
        if($('autocomplete-list').hidden || e.ctrlKey || e.metaKey || e.altKey) return;
        if(e.key==='ArrowDown'||e.key==='ArrowUp') {e.preventDefault(); suggestionIndex=(suggestionIndex+(e.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length; markSuggestion();}
        else if(e.key==='Enter'||e.key==='Tab') {e.preventDefault(); acceptSuggestion(suggestionIndex);}
        else if(e.key==='Escape') {e.preventDefault(); hideSuggestions();}
    });
    $('result-unit-search').addEventListener('input',filterResultUnits);
    $('result-unit-search').addEventListener('keydown',e=>{if(e.key==='Enter' && !$('result-unit').hidden){e.preventDefault();selectedUnit=$('result-unit').options[0].value;$('result-unit').value=selectedUnit;manualUnit=true;showResultChoice();}});
    $('result-unit').addEventListener('change',()=>{selectedUnit=$('result-unit').value; manualUnit=true; showResultChoice();});
    for(const [id,mode] of [['constants-button','constants'],['units-button','units'],['functions-button','functions']]) {$(id).addEventListener('mousedown',e=>e.preventDefault()); $(id).addEventListener('click',()=>{if($('insert-menu').open && menuMode===mode) closeMenu(); else openMenu(mode);});}
    $('menu-search').addEventListener('input',populateMenu); $('unit-group').addEventListener('change',populateMenu); $('menu-close').addEventListener('click',()=>{closeMenu();input.focus();});
    $('menu-search').addEventListener('keydown',e=>{if(e.key==='Enter'){e.preventDefault(); $('menu-items').querySelector('button')?.click();}});
    document.addEventListener('pointerdown',e=>{if($('insert-menu').open && !$('insert-menu').contains(e.target) && !e.target.closest('#constants-button, #units-button, #functions-button')) closeMenu();});
    $('copy-latex').addEventListener('click',async()=>{
        const status=$('action-status'); if(!currentLatex) {status.textContent='Enter a valid expression first.'; return;}
        let latex=currentLatex.replace(/\\color\{[^{}]*\}/g,'').trim();
        while(latex.startsWith('{') && latex.endsWith('}')) {
            let depth=0, enclosesAll=true;
            for(let i=0;i<latex.length;i++) {if(latex[i]==='\\') {i++; continue;} if(latex[i]==='{') depth++; else if(latex[i]==='}') depth--; if(depth===0 && i<latex.length-1) {enclosesAll=false; break;}}
            if(!enclosesAll || depth!==0) break;
            latex=latex.slice(1,-1).trim();
        }
        try {await navigator.clipboard.writeText(latex); status.textContent='LaTeX copied.';} catch {status.textContent='Could not copy LaTeX. Check clipboard permissions.';}
    });
    function savedResult(item) {
        const [expression]=engine.splitConversion(item.expression);
        const result=item.result || engine.evaluate(expression,item.angle==='deg'?'deg':'rad',variables);
        const choices=engine.conversions(result);
        let choice=choices.find(row=>row.key===item.unit);
        if(item.unit?.startsWith('eq:')) choice=engine.requestedConversion(result,item.unit.slice(3));
        if(!choice && choices.length) choice=choices.find(row=>row.key===engine.chooseDefault(result,expression,choices));
        const scaled=choice?scaledChoice(choice):{value:result.value,imag:result.imag||0,label:siUnit(result.dim)};
        const tex=`${complexNumber(scaled.value,scaled.imag)}${scaled.label==='1'?'':`\\,{\\color{teal}${mathUnit(scaled.label)}}`}`;
        const number=value=>String(value).replace(/e([+-]?\d+)/,'E$1');
        let value=number(scaled.value);
        if(scaled.imag) {
            const imaginary=`${number(Math.abs(scaled.imag))} * i`;
            const sign=scaled.imag<0?'-':'+';
            value=scaled.value?`(${value} ${sign} ${imaginary})`:`(${scaled.imag<0?'-':''}${imaginary})`;
        }
        let unit=scaled.label.replace('Δ°C','deltaC').replace('Δ°F','deltaF').replace('°C','degC').replace('°F','degF').replaceAll('²','^2').replaceAll('³','^3').replaceAll('rad/s','rad_s');
        if(choice?.reciprocal) return {tex,expression:`h*c/(${value} ${unit})`};
        if(choice?.temperatureKelvin!==undefined) return {tex,expression:`${number(choice.temperatureKelvin)} K_energy`};
        if(choice?.group==='Energy equivalent') unit=choice.key==='nm_energy'||choice.key==='eq:nm'||choice.key==='eq:nm_energy'?'nm_energy':unit+'_energy';
        return {tex,expression:unit==='1'?value:`${value} ${unit}`};
    }
    function renderSaved() {
        const list=$('saved-list'), entries=readStorage(savedKey,[]); list.replaceChildren();
        if(!Array.isArray(entries)||!entries.length) {list.textContent='No saved calculations yet.'; return;}
        entries.forEach((item,index)=>{const row=document.createElement('div'), restore=document.createElement('button'), formula=document.createElement('span'), resultDisplay=document.createElement('span'), useResult=document.createElement('button'), remove=document.createElement('button'); row.className='saved-row'; restore.type=useResult.type=remove.type='button'; restore.className='secondary saved-restore'; useResult.className=remove.className='secondary'; formula.textContent=item.expression; restore.setAttribute('aria-label',`Restore ${item.expression}`); useResult.textContent='Use result'; remove.textContent='Delete'; remove.setAttribute('aria-label',`Delete ${item.expression}`); restore.append(formula,resultDisplay);
            restore.addEventListener('click',()=>{ closeDialogs(); input.value=item.expression; $('angle-mode').value=item.angle==='deg'?'1':'0'; $('angle-label').textContent=item.angle==='deg'?'Deg':'Rad'; selectedUnit=item.unit||''; manualUnit=!!selectedUnit; $('result-unit-search').value=''; update(); input.focus();});
            remove.addEventListener('click',()=>{entries.splice(index,1); if(!writeStorage(savedKey,entries)) $('action-status').textContent='Could not update browser storage.'; renderSaved();}); row.append(restore,useResult,remove); list.append(row);
            try {
                const [expression,target]=engine.splitConversion(item.expression);
                const suffix=target?`\\;\\mathrm{eq}\\;${engine.formatExpression(target)}`:'';
                renderMath(formula,PhysicsMath.decimalLatex(engine.formatExpression(expression,variables)+suffix,preferences.decimalSeparator));
            } catch { /* Keep the original text for entries that cannot be parsed. */ }
            try {
                const saved=savedResult(item); resultDisplay.className='saved-result'; renderMath(resultDisplay,`= ${saved.tex}`);
                useResult.setAttribute('aria-label',`Use result of ${item.expression}`);
                useResult.addEventListener('click',()=>{closeDialogs();input.value+=(input.value && !/\s$/.test(input.value)?' ':'')+saved.expression; manualUnit=false; $('result-unit-search').value=''; update(); input.focus(); input.setSelectionRange(input.value.length,input.value.length);});
            } catch {useResult.hidden=true; resultDisplay.textContent='Result unavailable'; resultDisplay.className='saved-result';}
        });
    }
    $('save-calculation').addEventListener('click',()=>{if(setVariable()) return;if(!currentLatex) {$('action-status').textContent='Enter a valid expression first.'; return;} const entries=readStorage(savedKey,[]); if(!Array.isArray(entries)) return; entries.unshift({expression:input.value,angle:$('angle-mode').value==='1'?'deg':'rad',unit:selectedUnit,result:currentResult}); $('action-status').textContent=writeStorage(savedKey,entries)?'Calculation saved.':'Could not save in browser storage.'; renderSaved();});
    document.addEventListener('keydown',e=>{if((e.ctrlKey||e.metaKey)&&['k','e','y'].includes(e.key.toLowerCase())) {e.preventDefault();openMenu({k:'constants',e:'units',y:'functions'}[e.key.toLowerCase()]);} else if(e.key==='Escape'&&$('insert-menu').open){closeMenu();input.focus();}});
    ['hbar * 10 GHz','sqrt(16) + 2^3','sin(30 deg)','300 K eq eV','(2+3i)*2','20 degC - 10 degC','2 kg * 9.81 m / s^2','1 erg eq J'].forEach(example=>{const b=document.createElement('button');b.type='button';b.className='example-button';b.textContent=example;b.addEventListener('click',()=>{closeDialogs();input.value=example;input.focus();manualUnit=false;$('result-unit-search').value='';update();});$('examples').append(b);});
    $('angle-toggle').addEventListener('click',()=>{
        const degrees=$('angle-mode').value!=='1'; $('angle-mode').value=degrees?'1':'0';
        $('angle-toggle').setAttribute('aria-pressed',String(degrees));
        $('angle-toggle').setAttribute('aria-label',`Angle unit: ${degrees?'degrees':'radians'}. Switch to ${degrees?'radians':'degrees'}`);
        preferences.angleMode=degrees?'deg':'rad';writeStorage(settingsKey,preferences);
        $('angle-mode').dispatchEvent(new Event('input'));
    });
    for(const id of ['angle-toggle','save-calculation','copy-latex']) $(id).addEventListener('pointerdown',event=>event.preventDefault());
    document.querySelectorAll('.app-shell button').forEach(button=>button.addEventListener('pointerdown',event=>{if(event.button===0)event.preventDefault();}));
    $('expand-expression').addEventListener('click',()=>{
        const expanded=shell.classList.toggle('source-expanded');
        $('expand-expression').setAttribute('aria-expanded',String(expanded));
        $('expand-expression').textContent=expanded?'Collapse':'Expand';
        input.focus({preventScroll:true});
    });
    $('finish-editing').addEventListener('click',()=>{setVariable(); input.blur(); hideSuggestions();});
    $('result-details').addEventListener('click',()=>openDialog('details-dialog'));
    $('saved-button').addEventListener('click',()=>openDialog('saved-dialog'));
    $('examples-button').addEventListener('click',()=>openDialog('examples-dialog'));
    document.querySelectorAll('[data-close-dialog]').forEach(button=>button.addEventListener('click',()=>button.closest('dialog').close()));
    document.querySelectorAll('dialog').forEach(dialog=>{
        dialog.addEventListener('click',event=>{if(event.target===dialog) {const rect=dialog.getBoundingClientRect(); if(event.clientX<rect.left||event.clientX>rect.right||event.clientY<rect.top||event.clientY>rect.bottom) dialog.close();}});
    });
    $('insert-menu').addEventListener('close',()=>{for(const id of ['constants-button','units-button','functions-button']) $(id).setAttribute('aria-expanded','false');});
    function populateSettings() {
        for(const [key,value] of Object.entries(preferences)) $('setting-'+key).value=String(value);
    }
    let settingsChanged=false;
    function applySettings() {
        settingsChanged=true;
        $('angle-mode').value=preferences.angleMode==='deg'?'1':'0';
        manualUnit=false;
        update();renderSaved();syncViewport();
    }
    $('settings-dialog').addEventListener('close',()=>{
        if(settingsChanged) {mathEditor?.configure(preferences);settingsChanged=false;}
    });
    $('settings-button').addEventListener('click',()=>{populateSettings();openDialog('settings-dialog');});
    $('settings-form').addEventListener('submit',event=>event.preventDefault());
    $('settings-form').addEventListener('change',()=>{
        const next=Object.fromEntries(new FormData($('settings-form')));
        next.unitPrefixes=next.unitPrefixes==='true';
        preferences=CalculatorSettings.normalize(next);
        $('settings-status').textContent=writeStorage(settingsKey,preferences)?'Settings saved.':'Settings apply for this visit; browser storage is unavailable.';
        applySettings();
    });
    $('settings-reset').addEventListener('click',()=>{
        preferences={...CalculatorSettings.defaults};writeStorage(settingsKey,preferences);populateSettings();applySettings();$('settings-status').textContent='Default settings restored.';
    });
    let statusTimer;
    new MutationObserver(()=>{clearTimeout(statusTimer); if($('action-status').textContent) statusTimer=setTimeout(()=>{$('action-status').textContent='';},3500);}).observe($('action-status'),{childList:true});
    if(window.PhysicsMath && window.MathfieldElement) {
        MathfieldElement.soundsDirectory=null;
        MathfieldElement.computeEngine=null;
        mathEditor=PhysicsMath.attach(input,$('math-expression'),syncViewport,preferences,()=>variables);
        $('expression-history').hidden=false;
        for(const [id,redo] of [['undo-expression',false],['redo-expression',true]]) {
            $(id).addEventListener('click',()=>mathEditor.stepHistory(redo));
        }
        mathEditor.field.addEventListener('undo-state-change',refreshHistory);
        $('math-expression').addEventListener('focus',()=>requestAnimationFrame(showSuggestions));
        $('math-expression').addEventListener('blur',()=>requestAnimationFrame(()=>{if(!mathEditor.hasFocus() && !suggestionPointerActive)hideSuggestions();}));
        $('math-expression').addEventListener('click',showSuggestions);
        $('math-expression').addEventListener('selection-change',showSuggestions);
        $('math-expression').addEventListener('keydown',event=>{
            if(event.isComposing)return;
            if(event.key==='Enter' && !event.shiftKey && setVariable()) {event.preventDefault();event.stopPropagation();return;}
            if(!$('autocomplete-list').hidden && ['ArrowDown','ArrowUp','Enter','Tab','Escape'].includes(event.key)) {
                event.preventDefault();event.stopPropagation();
                if(event.key==='ArrowDown'||event.key==='ArrowUp') {suggestionIndex=(suggestionIndex+(event.key==='ArrowDown'?1:-1)+suggestions.length)%suggestions.length;markSuggestion();}
                else if(event.key==='Escape')hideSuggestions();else acceptSuggestion(suggestionIndex);
            }
        },true);
    }
    syncViewport();
    $('expression-highlight').parentElement.classList.add('syntax-active');
    renderSaved();
    const incomingExpression=new URLSearchParams(location.hash.slice(1)).get('expression');
    if(incomingExpression && incomingExpression.length<=240) {
        input.value=incomingExpression;
        update();
    } else {
        highlightExpression();
        refreshAnswer();
    }
    if(document.activeElement===document.body) input.focus({preventScroll:true});
})();
