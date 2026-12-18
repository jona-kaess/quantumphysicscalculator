/* MathLive is the editor; PhysicsEngine remains the only calculation engine. */
(function(root,factory) {
    if(typeof module==='object' && module.exports) module.exports=factory(require('./physics-engine.js'));
    else root.PhysicsMath=factory(root.PhysicsEngine);
})(typeof globalThis!=='undefined'?globalThis:this,function(engine) {
    const macros={}, symbols=new Map(), names=new Map();
    const encode=symbol=>[...symbol].map(c=>{let n=c.codePointAt(0);return [676,26,1].map(divisor=>{const digit=Math.floor(n/divisor);n%=divisor;return String.fromCharCode(97+digit);}).join('');}).join('');
    function register(symbol,definition,kind) {
        const name='qpc'+kind+encode(symbol);
        macros[name]={def:`\\textcolor{${kind==='C'?'#d8b5ef':'#84dbce'}}{${definition}}`,captureSelection:true,expand:false};
        symbols.set(name,symbol); names.set(kind+symbol,name);
    }
    for(const [symbol,c] of Object.entries(engine.constants)) register(symbol,c.latex,'C');
    for(const [symbol,u] of Object.entries(engine.units)) {
        const special={ohm:'\\Omega',degC:'{}^\\circ\\mathrm{C}',degF:'{}^\\circ\\mathrm{F}',deltaC:'\\Delta{}^\\circ\\mathrm{C}',deltaF:'\\Delta{}^\\circ\\mathrm{F}'};
        const definition=special[symbol] || (['u','mu','µ'].includes(u.prefix)?`\\mu\\mathrm{${u.base.replaceAll('_','\\_')}}`:`\\mathrm{${symbol.replaceAll('_','\\_')}}`);
        register(symbol,definition,'U');
    }
    function symbolLatex(symbol,kind) {
        const name=names.get(kind+symbol);
        return name?'\\'+name+' ':symbol;
    }
    const functionNameLatex=name=>`\\textcolor{#efc18d}{${engine.functionOperatorLatex(name)}}`;
    const variableLatex=name=>`\\textcolor{${engine.variableColor}}{${engine.variableSymbolLatex(name)}}`;
    const alphabeticRows={
        qwerty:['qwertyuiop','asdfghjkl','zxcvbnm'],
        qwertz:['qwertzuiop','asdfghjkl','yxcvbnm'],
        azerty:['azertyuiop','qsdfghjklm','wxcvbn'],
        dvorak:['pyfgcrl','aoeuidhtns','qjkxbmwvz']
    };
    const knownNames=[...Object.keys(engine.constants),...Object.keys(engine.units),...Object.keys(engine.functions),'eq','euler'];
    function nodeLatex(node) {
        if(node.kind==='constant') return symbolLatex(node.text,'C');
        if(node.kind==='unit') return symbolLatex(node.text,'U');
        if(node.kind==='variable') return variableLatex(node.text);
        if(node.kind==='number') {const [number,power]=node.text.split('E');return power===undefined?number:`${number}\\times10^{${power}}`;}
        if(node.kind==='imaginary') return '\\mathrm{i}';
        if(node.kind==='euler') return '\\operatorname{euler}';
        if(node.kind==='group') {
            const child=engine.ungroup(node);
            return ['unit','constant','variable','imaginary','euler'].includes(child.kind)?nodeLatex(child):`\\left(${nodeLatex(child)}\\right)`;
        }
        if(node.kind==='unary') return node.op+nodeLatex(node.child);
        if(node.kind==='postfix') return nodeLatex(node.child)+(node.op==='%'?'\\%':'!');
        if(node.kind==='function') {
            const args=node.args.map(nodeLatex);
            if(node.name==='frac') return `\\frac{${args[0]}}{${args[1]}}`;
            if(node.name==='sqrt') return `\\sqrt{${args[0]}}`;
            if(node.name==='abs') return `\\left|${args[0]}\\right|`;
            return `${functionNameLatex(node.name)}\\left(${args.join(';')}\\right)`;
        }
        if(node.kind==='/') return `\\frac{${nodeLatex(node.left)}}{${nodeLatex(node.right)}}`;
        if(node.kind==='^') return `{${nodeLatex(node.left)}}^{${nodeLatex(engine.ungroup(node.right))}}`;
        return nodeLatex(node.left)+(node.kind==='*'?(node.implicit?'\\,':'\\cdot '):node.kind)+nodeLatex(node.right);
    }
    function decimalLatex(latex,separator) {
        // A color group may end between the decimal mark and the next digit.
        return separator===','?latex.replace(/\.(?=\d)|(\d)\./g,'$1{,}'):latex;
    }
    function toLatex(source,options={}) {
        if(!source.trim()) return '';
        const assignment=engine.splitAssignment(source);
        if(assignment) return variableLatex(assignment.name)+' = '+toLatex(assignment.expression,options);
        const [expression,target]=engine.splitConversion(source);
        if(target!==null) return toLatex(expression,options)+'\\;\\operatorname{eq}\\;'+toLatex(target,options);
        try {return decimalLatex(nodeLatex(engine.parse(source,options.variables).tree),options.decimalSeparator);}
        catch {return source.replaceAll('\\','\\backslash ').replaceAll('*','\\cdot ').replaceAll('%','\\%');}
    }
    // Parse the editor's LaTeX into the calculator's existing, persistent syntax.
    // In particular, macros keep constants distinct from lookalike SI units.
    function fromLatex(latex) {
        let pos=0;
        const greek={hbar:'hbar',pi:'pi',alpha:'alpha',epsilon:'epsilon',varepsilon:'epsilon',mu:'mu',gamma:'gamma',lambda:'lambda',sigma:'sigma',Phi:'Phi',tau:'tau',nu:'nu',infty:'inf'};
        function group() {
            while(/\s/.test(latex[pos]||'') && pos<latex.length) pos++;
            if(latex[pos]==='{') {pos++;return read('}');}
            return token();
        }
        function token() {
            let c=latex[pos++];
            if(c===undefined) return '';
            if(c==='{') {
                if(latex.slice(pos,pos+2)===',}') {pos+=2;return '.';}
                const value=read('}');
                return /^(?:[A-Za-zµ_][A-Za-z0-9µ_]*|\d+(?:\.\d*)?|\.\d+)$/.test(value.trim())?' '+value.trim()+' ':'('+value+')';
            }
            if(c==='^') {
                const value=group().trim();
                // Keep baseline digits from becoming part of a numeric superscript.
                return /^[-+]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(value)?'^'+value+' ':'^('+value+')';
            }
            if(c==='_') return '_'+group().replace(/[()\s]/g,'');
            if(c!=='\\') return ({'−':'-','×':'*','÷':'/','⁄':'/','ℏ':'hbar','π':'pi','α':'alpha','µ':'mu',',':'.','=':' = '})[c]||c;
            const match=latex.slice(pos).match(/^[A-Za-z]+/);
            if(!match) {const escaped=latex[pos++]||'';return [',',';',':',' ','!'].includes(escaped)?(escaped==='!'?'':' '):escaped;}
            const command=match[0];pos+=command.length;
            // A following space only terminates the LaTeX command.
            if(latex[pos]===' ') pos++;
            if(symbols.has(command)) return ' '+symbols.get(command)+' ';
            if(['left','right','mleft','mright','big','Big','bigl','bigr','displaystyle','textstyle'].includes(command)) {if(latex[pos]==='.')pos++;return '';}
            if(['frac','dfrac','tfrac'].includes(command)) {
                const numerator=group().trim(),denominator=group().trim();
                // A fraction is a separate factor, even after an identifier.
                return ` frac(${numerator};${denominator})`;
            }
            if(['binom','dbinom','tbinom'].includes(command)) {const n=group(),k=group();return `binom(${n};${k})`;}
            if(command==='sqrt') {if(latex[pos]==='[')throw Error('Use a power for roots other than square roots.');return 'sqrt('+group()+')';}
            if(['mathrm','mathit','mathbf','mathsf','mathtt','operatorname','text','textnormal','mbox'].includes(command)) {const value=group();return value==='eq'?' eq ':value;}
            if(['textcolor','colorbox','class','htmlClass','htmlData'].includes(command)) {group();return group();}
            if(command==='color') {group();return '';}
            if(command==='placeholder') {group();return '';}
            if(['cdot','times','ast'].includes(command)) return '*';
            if(command==='div') return '/';
            if(command==='quad'||command==='qquad') return ' ';
            if(command==='lparen') return '(';
            if(command==='rparen') return ')';
            if(command==='lbrack') return '(';
            if(command==='rbrack') return ')';
            if(['vert','lvert','rvert'].includes(command)) return '|';
            if(command==='exponentialE') return 'euler';
            if(command==='imaginaryI') return 'i';
            if(command==='bar') return group()+'_bar';
            if(greek[command]) return greek[command];
            if(Object.hasOwn(engine.functions,command)) return command;
            throw Error(`Unsupported math command \\${command}.`);
        }
        function read(stop='') {
            let result='';
            while(pos<latex.length) {
                if(stop && latex[pos]===stop) {pos++;break;}
                if(/\s/.test(latex[pos])) {pos++;continue;}
                result+=token();
            }
            return result;
        }
        const source=read().replace(/\s+/g,' ').trim();
        return engine.splitAssignment(source)?source:source.replace(/(^| )=(?= |$)/g,'$1eq');
    }
    function wrapMathfield(field) {
        const style=document.createElement('style');
        style.textContent=`
            .ML__content { min-width: 0; overflow-x: auto; }
            .ML__latex.qpc-wrap, .ML__base.qpc-wrap { width: auto; white-space: normal; }
            .qpc-math-chunk { display: inline-block; white-space: nowrap; }
        `;
        field.shadowRoot.append(style);
        const createHTML=MathfieldElement.createHTML;
        const template=document.createElement('template');
        // Wrap MathLive's top-level render boxes before it positions the caret
        // and selection. Do not alter the editable atoms or nested math layout.
        MathfieldElement.createHTML=markup=>{
            if(!markup.startsWith('<span class="ML__latex" translate="no"'))return createHTML(markup);
            template.innerHTML=createHTML(markup);
            const base=template.content.querySelector('.ML__latex > .ML__base');
            if(!base)return createHTML(markup);
            const atoms=[...base.children];
            const breaks=atoms.filter((atom,index)=>/^([+−⋅=÷]|eq)$/.test(atom.textContent) &&
                atoms[index-1]?.style.width && !atoms[index-1].hasAttribute('data-atom-id'));
            if(!breaks.length)return createHTML(markup);
            const struts=[...base.parentElement.querySelectorAll(':scope > .ML__strut, :scope > .ML__strut--bottom')];
            let chunk;
            for(const atom of atoms) {
                if(!chunk || breaks.includes(atom)) {
                    chunk=document.createElement('span');
                    chunk.className='qpc-math-chunk';
                    chunk.append(...struts.map(strut=>strut.cloneNode()));
                    base.append(chunk);
                }
                chunk.append(atom);
            }
            struts.forEach(strut=>strut.remove());
            base.classList.add('qpc-wrap');
            base.parentElement.classList.add('qpc-wrap');
            return createHTML(template.innerHTML);
        };
    }
    function attach(input,field,onKeyboardChange,options={},getVariables=()=>({})) {
        if(!field || !rootAvailable()) return null;
        wrapMathfield(field);
        const keyboard=window.mathVirtualKeyboard;
        // MathLive uses 2 for Caps Lock. Toggle off instead, leaving its
        // one-shot Shift and normal key handling intact.
        const shiftCount=Object.getOwnPropertyDescriptor(Object.getPrototypeOf(keyboard),'shiftPressCount');
        if(shiftCount?.get && shiftCount.set) {
            Object.defineProperty(keyboard,'shiftPressCount',{
                configurable:true,
                get:shiftCount.get,
                set(value) {shiftCount.set.call(this,value===2?0:value);}
            });
        }
        let source=input.value, syncing=false, captured=null;
        let preferences=options;
        function configureKeyboard() {
            const decimal=preferences.decimalSeparator || '.';
            const layout=preferences.keyboardLayout || 'qwertz';
            MathfieldElement.decimalSeparator=decimal;
            window.mathVirtualKeyboard.alphabeticLayout=layout;
            const fraction={latex:'\\frac{#?}{#?}',class:'qpc-fraction-key',command:['insert','\\frac{#@}{#?}',{selectionMode:'placeholder'}]};
            const root={latex:'\\sqrt{#0}',class:'qpc-root-key'};
            const multiply={latex:'\\cdot',class:'qpc-multiply-key'};
            const power={label:'xⁿ',class:'qpc-power-key',insert:'^{#?}'};
            const pi={latex:'\\pi',insert:symbolLatex('pi','C')};
            const exponent={latex:'\\times10^{#?}',class:'qpc-exponent-key'};
            const hbar={label:'ℏ',insert:symbolLatex('hbar','C')};
            const conversion={label:'eq',insert:'\\;\\operatorname{eq}\\;'};
            const argumentSeparator={label:';',insert:';'};
            const nextField={label:'⇥',class:'qpc-next-key',command:'moveToNextPlaceholder'};
            const shiftedDigits=[fraction,root,multiply,power,exponent,pi,hbar,argumentSeparator,nextField,
                {label:'⌄',tooltip:'Hide keyboard',command:'hideVirtualKeyboard'}];
            const letters=alphabeticRows[layout].map(row=>[...row].map(letter=>({
                label:letter,key:letter,class:'hide-shift',shift:{label:letter.toUpperCase(),key:letter.toUpperCase()}
            })));
            // Shift still supplies capitals for case-sensitive unit names.
            letters[2].unshift('[shift]');
            letters[2].push('[backspace]');
            window.mathVirtualKeyboard.layouts=[{
                label:'123',tooltip:'Calculator',rows:[
                    ['7','8','9',fraction,root,'[backspace]'],
                    ['4','5','6',multiply,power,'('],
                    ['1','2','3','-',pi,')'],
                    ['0',{label:decimal,class:'qpc-decimal-key',command:'insertDecimalSeparator'},'+',exponent,'[left]','[right]'],
                    [hbar,conversion,argumentSeparator,nextField,{label:'⌫',command:'deleteBackward'},'[hide-keyboard]']
                ]
            },{
                label:'abc',tooltip:'Letters and unit symbols',rows:[
                    [...'1234567890'].map((digit,index)=>({label:digit,insert:digit,class:'hide-shift',shift:shiftedDigits[index]})),
                    ...letters,
                    [{latex:'-',class:'hide-shift',shift:'('},{latex:'+',class:'hide-shift',shift:')'},
                        {label:'=',insert:'=',class:'hide-shift',shift:conversion},
                        {label:'_',key:'_',class:'hide-shift',shift:{label:'!',insert:'!'}},
                        {label:'|',insert:'|',class:'hide-shift',shift:{label:'%',insert:'\\%'}},
                        {label:decimal,class:'qpc-abc-decimal',command:'insertDecimalSeparator'},
                        {label:'␣',insert:'\\;',width:2},'[left]','[right]']
                ]
            }];
        }
        configureKeyboard();
        field.macros={...field.macros,...macros};
        field.inlineShortcuts={};
        field.inlineShortcutTimeout=0;
        field.mathModeSpace='\\;';
        field.smartMode=false;
        field.smartFence=true;
        field.smartSuperscript=false;
        field.popoverPolicy='off';
        field.menuItems=[];
        field.onExport=(_field,latex)=>'$$'+latex.replace(/\\([A-Za-z]+)/g,(command,name)=>symbols.has(name)?macros[name].def:command)+'$$';

        field.onScrollIntoView=()=>{field.scrollIntoView({block:'nearest',inline:'nearest'});};
        input.hidden=true;
        field.hidden=false;
        input.parentElement.classList.add('math-mode');
        input.focus=()=>field.focus();
        input.blur=()=>{field.blur();window.mathVirtualKeyboard?.hide();};
        function repairInputSelection() {
            const sink=field.shadowRoot?.activeElement;
            if(!sink?.isContentEditable)return;
            const selection=field.shadowRoot.getSelection?.() || document.getSelection();
            if(!selection || sink.contains(selection.anchorNode))return;
            // Modal focus restoration can leave the browser caret on a toolbar
            // button while MathLive's formula selection is still correct.
            const range=document.createRange();range.selectNodeContents(sink);
            if(field.selection.ranges.every(([start,end])=>start===end))range.collapse(false);
            selection.removeAllRanges();selection.addRange(range);
        }
        function atomLetter(start,end) {
            const latex=field.getValue(start,end,'latex');
            if(/\\qpc[CU]/.test(latex))return '';
            try {const text=fromLatex(latex);return /^[A-Za-z0-9µ_]$/.test(text)?text:'';} catch {return '';}
        }
        // Empty atoms at the current depth delimit arguments and fraction branches.
        function branchStart(end,limit=0) {
            const depth=field.getElementInfo(end)?.depth || 0;
            for(let start=end-1;start>=limit;start--) {
                const info=field.getElementInfo(start);
                if(info && info.depth<=depth && !info.latex)return start;
            }
            return limit;
        }
        function nameAtCaret() {
            const position=field.position,ends=[position];
            // Include a closing subscript/macro branch when its boundary is empty.
            const closing=position<field.lastOffset?field.getElementInfo(position+1)?.latex || '':'';
            if(!field.getValue(position,position+1,'latex') && /_|\\qpc/.test(closing) && !/\\(?:frac|sqrt|left)/.test(closing))ends.push(position+1);
            let candidate=null;
            for(const end of ends) {
                const first=branchStart(end,Math.max(0,end-80));
                for(let start=end-1;start>=first;start--) {
                    const latex=field.getValue(start,end,'latex');
                    if(/=|\\[;, :]/.test(latex))break;
                    let word;
                    try {
                        const text=fromLatex(latex);
                        if(/(?:^|\s)eq\s/.test(text))break;
                        word=text.replace(/\s/g,'');
                    } catch {continue;}
                    if(/[+*/(),^=;|\-]/.test(word))break;
                    if(!/^[A-Za-zµ][A-Za-z0-9µ_]*$/.test(word))continue;
                    if(/[A-Za-zµ_]/.test(start>0?atomLetter(start-1,start):''))continue;
                    candidate={start,end,word,latex};
                }
            }
            return candidate;
        }
        function normalizeName() {
            const range=nameAtCaret();
            if(!range)return;
            const {word,latex}=range;
            let tex;
            if(Object.hasOwn(engine.constants,word))tex=symbolLatex(word,'C');
            else if(Object.hasOwn(engine.units,word))tex=symbolLatex(word,'U');
            else if(word==='eq')tex='\\textcolor{#edf2f8}{eq}';
            else if(word==='euler')tex='\\operatorname{euler}';
            else if(Object.hasOwn(engine.functions,word)) {
                if(latex.includes(engine.functionOperatorLatex(word)))return;
                tex=functionNameLatex(word);
            } else if(Object.hasOwn(getVariables(),word)) tex=variableLatex(word);
            else if(/\\qpc[CU]/.test(latex) && knownNames.some(name=>name.startsWith(word))) {
                // A complete symbol can be the beginning of a longer name:
                // G → GHz, m → mu_B, c → cos. Keep that continuation editable.
                tex='\\textcolor{#edf2f8}{'+word+'}';
            } else return;
            if(latex.trim()===tex.trim())return;
            // Replacing a typed name with its symbol is part of the same edit,
            // not a separate step that redo should stop at.
            field._mathfield?.popUndoStack();
            field.selection={ranges:[[range.start,range.end]],direction:'forward'};
            field.insert(tex,{format:'latex',selectionMode:'after',silenceNotifications:true});
            field.applyStyle({color:'#edf2f8'},{operation:'set',silenceNotifications:true});
        }
        function readField(event) {
            if(syncing)return;
            syncing=true;
            try {if(!event?.inputType?.startsWith('history'))normalizeName();} finally {syncing=false;}
            try {source=fromLatex(field.getValue('latex'));field.dataset.parseError='';}
            catch(error) {source='';field.dataset.parseError=error.message;}
            // MathLive can restore a fraction with an empty branch rather than
            // the visible placeholder that was there before typing.
            field.dataset.incomplete=String(/\\placeholder(?:\{|\[)/.test(field.value) || /\bfrac\(\s*;|;\s*\)/.test(source));
            input.value=source;
            input.setSelectionRange(source.length,source.length);
            input.dispatchEvent(new Event('input',{bubbles:true}));
        }
        field.addEventListener('input',readField);
        // The on-screen field key must not tab into unrelated app controls.
        let nextFieldSelection=null,nextFieldTimer;
        document.addEventListener('pointerdown',event=>{
            if(!event.target.closest?.('.qpc-next-key'))return;
            nextFieldSelection=field.selection;
            clearTimeout(nextFieldTimer);
            nextFieldTimer=setTimeout(()=>{nextFieldSelection=null;},500);
        },true);
        field.addEventListener('move-out',event=>{
            if(!nextFieldSelection)return;
            event.preventDefault();
            let target=nextFieldSelection;
            for(let offset=0;offset<field.lastOffset;offset++) {
                const latex=field.getValue(offset,offset+1,'latex');
                if(latex.includes('\\placeholder') && !/\\(?:frac|sqrt|left)/.test(latex)) {target={ranges:[[offset,offset+1]],direction:'forward'};break;}
            }
            field.selection=target;
            nextFieldSelection=null;
        });

        const keyboardObserver=new ResizeObserver(onKeyboardChange);
        let observedKeyboard=null;
        function observeKeyboard() {
            requestAnimationFrame(()=>{
                const panel=document.querySelector('.MLK__backdrop');
                if(panel && panel!==observedKeyboard) {keyboardObserver.disconnect();keyboardObserver.observe(panel);observedKeyboard=panel;}
                onKeyboardChange();
            });
        }
        window.mathVirtualKeyboard?.addEventListener('geometrychange',observeKeyboard);
        const preferTouchKeyboard=window.matchMedia('(pointer: coarse)').matches || navigator.maxTouchPoints>0 || /Android|iPhone|iPad/.test(navigator.userAgent);
        field.addEventListener('focus',()=>{
            if(preferTouchKeyboard) window.mathVirtualKeyboard.show();
            observeKeyboard();
        });
        field.addEventListener('pointerdown',event=>{
            field.focus();
            if(preferTouchKeyboard || event.pointerType==='touch') window.mathVirtualKeyboard.show();
            observeKeyboard();
        });
        field.addEventListener('blur',()=>{window.mathVirtualKeyboard?.hide();onKeyboardChange();});
        function sync() {
            if(input.value===source)return;
            source=input.value;syncing=true;
            const latex=toLatex(source,{...preferences,variables:getVariables()});
            const options={silenceNotifications:true,selectionMode:'after'};
            // Treat a clear, restore, or example as its own edit. MathLive's
            // setValue resets the initial snapshot before the first edit.
            field._mathfield?.stopCoalescingUndo();
            if(latex && !field.canUndo())field.insert(latex,{...options,format:'latex',insertionMode:'replaceAll'});
            else field.setValue(latex,options);
            field.dataset.incomplete=String(/\\placeholder(?:\{|\[)/.test(field.value));
            field.dataset.parseError='';syncing=false;
        }
        function completions() {
            if(!field.hasFocus())return {items:[]};
            const before=field.getValue(0,field.position,'latex');
            const range=nameAtCaret();
            const {start=field.position,end=field.position,word=''}=range || {};
            let prefix='';try {prefix=fromLatex(before);} catch {return {items:[]};}
            const target=engine.splitAssignment(prefix)?null:engine.splitConversion(prefix)[1];
            if(target==='')return {...engine.completions(prefix,prefix.length,getVariables()),mathStart:field.position,mathEnd:field.position};
            if(!/^[A-Za-zµ][A-Za-z0-9µ_]*$/.test(word))return {items:[]};
            const context=target!==null?'eq '+word:word;
            return {...engine.completions(context,context.length,getVariables()),mathStart:start,mathEnd:end};
        }
        function insertItem(item,range) {
            if(range)field.selection={ranges:[[range.mathStart,range.mathEnd]],direction:'forward'};
            else if(captured)field.selection=captured;
            let tex;
            const argument=range?'#?':'#0';
            if(item.type==='constant' && engine.constants[item.symbol])tex=symbolLatex(item.symbol,'C');
            else if(item.type==='variable')tex=variableLatex(item.symbol);
            else if(item.type==='unit')tex=symbolLatex(item.symbol,'U');
            else if(item.type==='operator')tex='\\;\\operatorname{eq}\\;';
            else if(item.symbol==='sqrt')tex=`\\sqrt{${argument}}`;
            else if(item.symbol==='frac')tex=`\\frac{${argument}}{#?}`;
            else if(item.symbol==='abs')tex=`\\left|${argument}\\right|`;
            else if(item.type==='function')tex=`${functionNameLatex(item.symbol)}\\left(${argument}${!item.typed && engine.functionArity[item.symbol]===2?';#?':''}\\right)`;
            else tex=item.symbol==='euler'?'\\operatorname{euler}':item.symbol;
            field.insert(tex,{format:'latex',selectionMode:'placeholder',focus:true});captured=null;readField();
        }
        function isImplicitFactor(node) {
            if(node.kind==='*')return node.implicit && isImplicitFactor(node.left) && isImplicitFactor(node.right);
            return !['+','-','/'].includes(node.kind);
        }
        function fractionBoundary(position,direction,variables) {
            const depth=field.getElementInfo(position)?.depth || 0;
            let boundary=position;
            // Read only complete atoms in this branch, including macros and
            // adjacent implicit factors, but never cross a top-level operator.
            for(let offset=position+direction;offset>=0 && offset<=field.lastOffset;offset+=direction) {
                const info=field.getElementInfo(offset);
                if(info.depth<depth || (!info.latex && info.depth===depth && direction>0))break;
                const atom=direction<0?field.getElementInfo(offset+1):info;
                try {
                    if(atom.depth===depth && /^(?:[+*/=;\-]|eq)$/.test(fromLatex(atom.latex)))break;
                    if(info.depth!==depth || /^\\[;, :]/.test(atom.latex))continue;
                    const latex=field.getValue(Math.min(position,offset),Math.max(position,offset),'latex');
                    if(isImplicitFactor(engine.parse(fromLatex(latex),variables).tree))boundary=offset;
                } catch { /* Partial macro or incomplete factor: try the next boundary. */ }
                if(!info.latex && info.depth===depth)break;
            }
            return boundary;
        }
        function insertFraction() {
            const selected=field.selection.ranges.some(([start,end])=>start!==end);
            let numerator='#?',denominator='#?';
            if(selected) {
                numerator=field.selection.ranges.map(([start,end])=>field.getValue(Math.min(start,end),Math.max(start,end),'latex')).join('');
            } else {
                const position=field.position;
                const variables=getVariables();
                const start=fractionBoundary(position,-1,variables),end=fractionBoundary(position,1,variables);
                if(start<position)numerator=field.getValue(start,position,'latex');
                if(end>position)denominator=field.getValue(position,end,'latex');
                field.selection={ranges:[[start,end]],direction:'forward'};
            }
            const filled=numerator!=='#?' && denominator!=='#?';
            field.insert(`\\frac{${numerator}}{${denominator}}`,{format:'latex',selectionMode:filled?'after':'placeholder',focus:true});
            if(filled)field.executeCommand('moveToPreviousChar');
            readField();
        }
        function closeFunction() {
            const original=field.selection;
            for(let level=0;level<20;level++) {
                const current=field.getElementInfo(field.position),next=field.getElementInfo(field.position+1);
                if(!next || !current || next.depth>=current.depth)break;
                if(/\\(?:sqrt|left[|(])/.test(next.latex)) {
                    field.executeCommand('moveAfterParent');readField();return true;
                }
                if(!/\\frac/.test(next.latex))break;
                field.executeCommand('moveAfterParent');
            }
            field.selection=original;return false;
        }
        field.addEventListener('beforeinput',event=>{
            if(syncing)return;
            if(event.data===')' && closeFunction())event.preventDefault();
            else if(event.data==='\\frac{#@}{#?}' || event.data==='/') {
                event.preventDefault();setTimeout(insertFraction,0);
            } else if(['(','\\left(\\right?','\\left(\\right)'].includes(event.data)) {
                const range=nameAtCaret();
                if(!range || range.word==='frac' || !Object.hasOwn(engine.functions,range.word))return;
                event.preventDefault();
                setTimeout(()=>insertItem({type:'function',symbol:range.word,typed:true},{mathStart:range.start,mathEnd:range.end}),0);
            }
        });
        function historyKey() {
            const latex=field.value;
            try {return [fromLatex(latex),latex.includes('\\placeholder')].join(':');}
            catch {return latex;}
        }
        function stepHistory(redo) {
            const before=historyKey();
            const canStep=()=>redo?field.canRedo():field.canUndo();
            while(canStep() && historyKey()===before) {
                if(!field.executeCommand(redo?'redo':'undo'))break;
            }
        }
        document.addEventListener('keydown',event=>{
            if(event.isComposing || event.altKey || !(event.ctrlKey || event.metaKey) || event.key.toLowerCase()!=='z')return;
            // A toolbar action can leave focus outside the field, but dialog
            // inputs should still use the browser's own text-editing history.
            if(document.querySelector('dialog[open]') ||
                (event.target!==field && event.target.closest?.('input, textarea, select, [contenteditable="true"]')))return;
            event.preventDefault();
            event.stopImmediatePropagation();
            stepHistory(event.shiftKey);
        },true);
        field.addEventListener('keydown',event=>{
            if(event.isComposing || event.ctrlKey || event.metaKey || event.altKey)return;
            if(event.key.length===1)repairInputSelection();
            if(event.key===')' && closeFunction()) {event.preventDefault();event.stopImmediatePropagation();return;}
            if(event.key==='(') {
                const range=nameAtCaret();
                if(range && range.word!=='frac' && Object.hasOwn(engine.functions,range.word)) {
                    event.preventDefault();event.stopImmediatePropagation();
                    insertItem({type:'function',symbol:range.word,typed:true},{mathStart:range.start,mathEnd:range.end});return;
                }
            }
            if(['*','/',';',','].includes(event.key)) {
                event.preventDefault();event.stopImmediatePropagation();
                if(event.key==='/')insertFraction();
                else if(event.key===',')field.executeCommand('insertDecimalSeparator');
                else {field.insert(event.key==='*'?'\\cdot ':';',{format:'latex',focus:true});readField();}
            }
        },true);
        field.setValue(toLatex(source,{...preferences,variables:getVariables()}),{silenceNotifications:true});
        function configure(next) {
            const original=field.value;
            let latex=original.replace(/\{,\}/g,'.');
            const keyboardChanged=preferences.decimalSeparator!==next.decimalSeparator || preferences.keyboardLayout!==next.keyboardLayout;
            preferences=next;
            if(keyboardChanged)configureKeyboard();
            latex=decimalLatex(latex,preferences.decimalSeparator);
            if(latex===original)return;
            // A modal restores the keyboard sink asynchronously. Avoid replacing
            // its selection during that transfer, or overwriting newer edits.
            setTimeout(()=>{
                if(field.value!==original)return;
                const selection=field.selection;
                syncing=true;
                try {field.setValue(latex,{silenceNotifications:true});field.selection=selection;} finally {syncing=false;}
            },100);
        }
        return {field,sync,completions,insertItem,configure,stepHistory,hasFocus:()=>field.hasFocus(),capture:()=>{captured=field.selection;},read:readField};
    }
    function rootAvailable() {return typeof window!=='undefined' && !!window.MathfieldElement;}
    function keyboardHeight() {
        if(typeof window==='undefined' || !window.mathVirtualKeyboard?.visible)return 0;
        const panel=document.querySelector('.MLK__backdrop');
        if(!panel)return window.mathVirtualKeyboard.boundingRect.height;
        let top=panel.getBoundingClientRect().top;
        document.querySelectorAll('.MLK__layer.is-visible .MLK__toolbar').forEach(toolbar=>{
            const rect=toolbar.getBoundingClientRect();if(rect.width && rect.height)top=Math.min(top,rect.top);
        });
        const viewport=window.visualViewport;
        return Math.ceil((viewport?.offsetTop || 0)+(viewport?.height || window.innerHeight)-top);
    }
    return {toLatex,fromLatex,decimalLatex,symbolLatex,macros,attach,keyboardHeight};
});
