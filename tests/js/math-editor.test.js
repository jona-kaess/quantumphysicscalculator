const test=require('node:test');
const assert=require('node:assert/strict');
const engine=require('../../assets/js/physics-engine.js');
const math=require('../../assets/js/math-editor.js');
const close=(a,b)=>assert.ok(Math.abs(a-b)<=Math.max(1e-300,Math.abs(b)*1e-12),`${a} != ${b}`);

test('math editor round trips expressions without changing physics',()=>{
    const cases=['hbar * 10 GHz','7/8','frac(1+2;3+3)','frac(1,frac(2,3))','sqrt(9 m^2)',
        'sin(pi/2)','2**3**2','1E6 + 2E-3','(2+3i)*2','5V / 10A','5V / 10 A',
        '20 degC - 10 degC','mu_B * 1 T','k_B * 300 K','1 fF/m^2','-2^2'];
    for(const source of cases) {
        const before=engine.evaluate(source),roundtrip=math.fromLatex(math.toLatex(source)),after=engine.evaluate(roundtrip);
        close(after.value,before.value);close(after.imag||0,before.imag||0);
        assert.deepEqual(after.dim,before.dim,source);
        assert.deepEqual(after.used,before.used,source);
    }
});
test('all constants and units have stable distinct editor symbols',()=>{
    for(const [symbol,c] of Object.entries(engine.constants)) {
        const latex=math.toLatex(symbol),parsed=math.fromLatex(latex);
        assert.equal(parsed,symbol);close(engine.evaluate(parsed).value,c.value);
    }
    for(const symbol of Object.keys(engine.units)) {
        const source='1 '+symbol;
        assert.equal(math.fromLatex(math.toLatex(source)),source);
    }
    assert.notEqual(math.toLatex('F'),math.toLatex('F_const'));
});
test('standard LaTeX fractions, powers and constants are accepted',()=>{
    assert.equal(math.fromLatex('\\frac{1+2}{3+3}'),'frac(1+2;3+3)');
    close(engine.evaluate(math.fromLatex('\\hbar\\cdot 10\\,\\mathrm{GHz}')).value,engine.evaluate('hbar * 10 GHz').value);
    close(engine.evaluate(math.fromLatex('\\sqrt{9} + 2^{3}')).value,11);
    assert.equal(math.fromLatex('\\mu_B'),'mu_B');
    assert.equal(math.fromLatex('\\frac{\\placeholder{}}{2}'),'frac(;2)');
    assert.throws(()=>math.fromLatex('\\unknown{1}'),/Unsupported math command/);
});
test('conversion suffixes survive mathematical editing',()=>{
    for(const source of ['300 K eq eV','1 eV eq GHz','1 m eq cm','1m=cm']) {
        const result=math.fromLatex(math.toLatex(source));
        assert.match(result,/\s+eq\s+/);
        const [expression,target]=result.split(/\s+eq\s+/);
        assert.ok(Number.isFinite(engine.requestedConversion(engine.evaluate(expression),target,expression).value));
    }
    assert.equal(math.fromLatex('1=2'),'1 eq 2');
});

test('new scientific functions and absolute-value delimiters survive editing',()=>{
    for(const source of ['log(8,2)','erf(-1)','binom(12,2)','nCr(3,2)','2|-1|','||-2||']) {
        const output=math.fromLatex(math.toLatex(source));
        close(engine.evaluate(output).value,engine.evaluate(source).value);
    }
    assert.equal(math.fromLatex('\\left\\lvert-1\\right\\rvert'),'|-1|');
    assert.equal(math.fromLatex('\\binom{5}{2}'),'binom(5;2)');
});

test('legacy saved unit powers render without redundant parentheses',()=>{
    const saved='2 ((cm))^((-3))';
    const latex=math.toLatex(saved);
    assert.match(latex,/\^\{-3\}/);
    assert.doesNotMatch(latex,/\\left|\\right/);
    const source=math.fromLatex(latex);
    assert.equal(source.replace(/\s+/g,' '),'2 cm ^-3');
    close(engine.evaluate(source).value,engine.evaluate(saved).value);
    assert.doesNotMatch(engine.formatExpression(saved),/\\left|\\right/);
});

test('compact rendering preserves meaningful groups in bases and exponents',()=>{
    for(const source of ['(-2)^2','(2+3)^2','2^(1+2)','2^(3*4)','(2 + 3*i) cm^-3','(2E3)^2','2 (3)']) {
        const roundtrip=math.fromLatex(math.toLatex(source));
        const before=engine.evaluate(source), after=engine.evaluate(roundtrip);
        close(after.value,before.value);
        close(after.imag||0,before.imag||0);
        assert.deepEqual(after.dim,before.dim,source);
    }
});

test('baseline numbers after a superscript are separate factors',()=>{
    const cm=math.symbolLatex('cm','U'), nm=math.symbolLatex('nm','U');
    const latex=String.raw`5\times10^{10}${cm}^{-2}\cdot40\cdot40${nm}^{2}345`;
    const result=engine.evaluate(math.fromLatex(latex));
    close(result.value,276);
    assert.deepEqual(result.dim,engine.dimensions.scalar);
    close(engine.evaluate(math.fromLatex('2^{-3}.5')).value,0.0625);
    close(engine.evaluate(math.fromLatex('2^{34}')).value,2**34);
});

test('symbol boundaries, decimal commas and compound conversion targets remain unambiguous',()=>{
    const constant=math.symbolLatex('hbar','C');
    assert.equal(math.fromLatex(constant+'5'),'hbar 5');
    close(engine.evaluate(math.fromLatex(constant+'5')).value,engine.evaluate('hbar * 5').value);
    assert.equal(math.fromLatex('1{,}25\\cdot 2'),'1.25*2');
    assert.match(math.toLatex('1.25',{decimalSeparator:','}),/1\{,\}25/);
    const target=math.fromLatex(math.toLatex('gamma_e eq GHz/T'));
    const [expression,unit]=target.split(/\s+eq\s+/);
    close(engine.requestedConversion(engine.evaluate(expression),unit).value,engine.requestedConversion(engine.evaluate('gamma_e'),'GHz/T').value);
});

test('function separators stay distinct from both decimal marks',()=>{
    for(const decimalSeparator of ['.',',']) {
        const latex=math.toLatex('pow(1.5,2)',{decimalSeparator});
        assert.ok(latex.includes(decimalSeparator===','?'1{,}5;2':'1.5;2'));
        assert.equal(math.fromLatex(latex),'pow(1.5;2)');
    }
    assert.equal(math.fromLatex('pow(1,5;2)'),'pow(1.5;2)');
    const styled=math.decimalLatex('pow(\\textcolor{#edf2f8}{1.}5;2)',',');
    assert.ok(styled.includes('{1{,}}5;2'));
    assert.equal(math.fromLatex(styled),'pow(1.5;2)');
});

test('special function names with underscores, digits and aliases survive the math editor round trip',()=>{
    for(const expression of ['log_ndtr(-3)','log_expit(-8)','J0(0)','beta(2;3)','Wm1(-0.2)','normcdf(1)']) {
        assert.equal(math.fromLatex(math.toLatex(expression)),expression);
    }
});

test('assignments and colored variable references round trip through LaTeX',()=>{
    const variables={a:{value:1,imag:0,dim:engine.dimensions.temperature}};
    for(const source of ['a = 1K','sample_2 = 2*a','copy = a + 1 K']) {
        const latex=math.toLatex(source,{variables});
        assert.match(latex,/#b9da84/);
        const roundTrip=engine.splitAssignment(math.fromLatex(latex));
        assert.equal(roundTrip.name,engine.splitAssignment(source).name);
        assert.equal(engine.evaluate(roundTrip.expression,'rad',variables).value,source.startsWith('a')?1:2);
    }
    assert.equal(math.fromLatex('a=1'),'a = 1');
    assert.equal(math.fromLatex('m=cm'),'m eq cm');
});

test('a variable immediately before a visual fraction remains a separate factor',()=>{
    const variables={a:engine.variableValue(engine.evaluate('3 K'),'3 K')};
    for(const factor of ['a',String.raw`\textcolor{#b9da84}{\mathrm{a}}`]) {
        const source=math.fromLatex(factor+String.raw`\frac{a}{a}+1\,\mathrm{K}`);
        assert.equal(source,'a frac(a;a)+1 K');
        const result=engine.evaluate(source,'rad',variables);
        assert.equal(result.value,4);
        assert.deepEqual(result.dim,engine.dimensions.temperature);
    }
});
