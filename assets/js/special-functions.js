/* Scalar special functions for the offline calculator. */
(function(root,factory) {
    if(typeof module==='object' && module.exports) module.exports=factory();
    else root.PhysicsSpecial=factory();
})(typeof globalThis!=='undefined'?globalThis:this,function() {
    'use strict';
    const SQRT_PI=Math.sqrt(Math.PI);
    const LOG_SQRT_2PI=Math.log(2*Math.PI)/2;
    const EULER_GAMMA=0.5772156649015329;

    function sinPi(x) {
        const nearest=Math.round(x);
        const reduced=Math.sin(Math.PI*(x-nearest));
        return nearest%2===0?reduced:-reduced;
    }

    function erfSeries(x) {
        // Positive-term expansion of exp(x²) · erf(x).
        let term=1, sum=1;
        for(let n=1;term>Number.EPSILON*sum;n++) {
            term*=2*x*x/(2*n+1);
            sum+=term;
        }
        return (2/SQRT_PI)*x*Math.exp(-x*x)*sum;
    }

    function erfcx(x) {
        if(x<0) return 2*Math.exp(x*x)-erfcx(-x);
        if(x<2) return Math.exp(x*x)*(1-erfSeries(x));
        // Laplace continued fraction (DLMF 7.9.1), evaluated backwards.
        let denominator=x;
        for(let n=80;n>0;n--) denominator=x+(n/2)/denominator;
        return (1/SQRT_PI)/denominator;
    }

    function logErfcPositive(x) {
        return Math.log(erfcx(x))-x*x;
    }

    function erfc(x) {
        if(x<0) return 2-erfc(-x);
        if(x<2) return 1-erfSeries(x);
        return Math.exp(logErfcPositive(x));
    }

    function erf(x) {
        const magnitude=Math.abs(x);
        return Math.sign(x)*(magnitude<2?erfSeries(magnitude):1-erfc(magnitude));
    }

    function bisect(low,high,belowRoot) {
        for(let i=0;i<80;i++) {
            const middle=(low+high)/2;
            if(middle===low || middle===high) break;
            if(belowRoot(middle)) low=middle;
            else high=middle;
        }
        return (low+high)/2;
    }

    function erfinv(x) {
        if(Math.abs(x)>=1) return NaN;
        if(Math.abs(x)<1e-8) return x*SQRT_PI/2;
        if(Math.abs(x)>0.5) return Math.sign(x)*erfcinv(1-Math.abs(x));
        return Math.sign(x)*bisect(0,0.5,value=>erfSeries(value)<Math.abs(x));
    }

    function erfcinv(p) {
        if(p<=0 || p>=2) return NaN;
        if(p>1) return -erfcinv(2-p);
        if(p>0.5) return erfinv(1-p);
        const logTarget=Math.log(p);
        // Even the smallest positive IEEE-754 value has its root below 28.
        return bisect(0,28,x=>logErfcPositive(x)>logTarget);
    }

    function ndtr(x) {
        return erfc(-x/Math.SQRT2)/2;
    }

    function ndtri(p) {
        if(p<=0 || p>=1) return NaN;
        return p<0.5?-Math.SQRT2*erfcinv(2*p):Math.SQRT2*erfcinv(2*(1-p));
    }

    function stirlingCorrection(x) {
        const z=1/x, z2=z*z;
        return z*(1/12+z2*(-1/360+z2*(1/1260+z2*(-1/1680+z2*(1/1188-z2*691/360360)))));
    }

    function gammaSign(x) {
        if(x>0) return 1;
        return Number.isInteger(x)?NaN:Math.sign(sinPi(x));
    }

    function logAbsGamma(x) {
        if(x<=0) {
            if(Number.isInteger(x)) return NaN;
            return Math.log(Math.PI)-Math.log(Math.abs(sinPi(x)))-logAbsGamma(1-x);
        }
        if(x===1 || x===2) return 0;
        let shift=0;
        while(x<10) {
            shift-=Math.log(x);
            x++;
        }
        return (x-0.5)*Math.log(x)-x+LOG_SQRT_2PI+stirlingCorrection(x)+shift;
    }

    function gamma(x) {
        if(Number.isInteger(x) && x>0 && x<=171) {
            let value=1;
            for(let k=2;k<x;k++) value*=k;
            return value;
        }
        return gammaSign(x)*Math.exp(logAbsGamma(x));
    }

    function digamma(x) {
        if(x<=0) {
            if(Number.isInteger(x)) return NaN;
            const reduced=x-Math.round(x);
            return digamma(1-x)-Math.PI*Math.cos(Math.PI*reduced)/Math.sin(Math.PI*reduced);
        }
        let shift=0;
        while(x<10) {
            shift-=1/x;
            x++;
        }
        const z=1/x, z2=z*z;
        return Math.log(x)-z/2-z2*(1/12+z2*(-1/120+z2*(1/252+z2*(-1/240+z2/132))))+shift;
    }

    function logBeta(a,b) {
        if(a<=0 || b<=0) return NaN;
        if(a===1 || b===1) return -Math.log(a===1?b:a);
        // Shift the arguments before combining Stirling expansions. Taking
        // their difference directly would lose precision for large arguments.
        const logRatio=(x,y)=>Number.isFinite(y/x)?Math.log1p(y/x):Math.log(y)-Math.log(x);
        let shift=0;
        while(a<10) {
            shift+=logRatio(a,b);
            a++;
        }
        while(b<10) {
            shift+=logRatio(b,a);
            b++;
        }
        const maximum=Math.max(a,b), minimum=Math.min(a,b);
        const logSum=Math.log(maximum)+Math.log1p(minimum/maximum);
        return shift-(a-0.5)*logRatio(a,b)-(b-0.5)*logRatio(b,a)-logSum/2
            +LOG_SQRT_2PI+stirlingCorrection(a)+stirlingCorrection(b)-stirlingCorrection(a+b);
    }

    function bessel(order,secondKind,x) {
        if(secondKind && x<=0) return NaN;
        const sign=order===1 && x<0?-1:1;
        x=Math.abs(x);
        if(x===0) return order===0?1:0;
        if(x<=12) {
            // DLMF 10.2.2 and 10.8.1. The Y-series shares the J terms.
            const square=-((x/2)**2);
            let term=1, sum=1, harmonic=0, harmonicOffset=order, weightedSum=order;
            for(let k=1;Math.abs(term)>Number.EPSILON;k++) {
                term*=square/(k*(k+order));
                sum+=term;
                harmonic+=1/k;
                harmonicOffset+=1/(k+order);
                weightedSum+=term*(harmonic+harmonicOffset);
            }
            const leading=order===0?1:x/2;
            const j=leading*sum;
            if(!secondKind) return sign*j;
            return (2/Math.PI)*((Math.log(x)-Math.LN2+EULER_GAMMA)*j-leading*weightedSum/2)
                -(order===0?0:(2/Math.PI)/x);
        }
        // DLMF 10.17: stop the asymptotic expansion at the smallest term.
        let term=1, even=1, odd=0;
        for(let k=1;k<=64;k++) {
            const next=(term/x)*(4*order*order-(2*k-1)**2)/(8*k);
            if(Math.abs(next)>=Math.abs(term)) break;
            term=next;
            const signed=k%4>=2?-term:term;
            if(k%2===0) even+=signed;
            else odd+=signed;
            if(Math.abs(term)<Number.EPSILON) break;
        }
        // Resolve the phase with sin(x) and cos(x) without subtracting from x.
        const sin=Math.sin(x), cos=Math.cos(x);
        const phaseCos=(order===0?cos+sin:sin-cos)/Math.SQRT2;
        const phaseSin=(order===0?sin-cos:-sin-cos)/Math.SQRT2;
        const amplitude=Math.sqrt((2/Math.PI)/x);
        return sign*amplitude*(secondKind?phaseSin*even+phaseCos*odd:phaseCos*even-phaseSin*odd);
    }

    function elliptic(m,secondKind) {
        if(m>1 || (m===1 && !secondKind)) return NaN;
        if(m===1) return 1;
        if(secondKind && m<0) return Math.sqrt(1-m)*elliptic(m/(m-1),true);
        // AGM form of K and E (DLMF 19.8.5 and 19.8.6).
        let a=1, b=Math.sqrt(1-m), multiplier=1, correction=m/2;
        while(Math.abs(a-b)>Number.EPSILON*a) {
            const difference=(a-b)/2;
            correction+=multiplier*difference*difference;
            multiplier*=2;
            const mean=(a+b)/2;
            b=Math.sqrt(a*b);
            a=mean;
        }
        const k=(Math.PI/2)/a;
        return secondKind?k*(1-correction):k;
    }

    function lambertw(x,branch=0) {
        const lower=-1/Math.E;
        if(x<lower || (branch!==0 && branch!==-1) || (branch===-1 && x>=0)) return NaN;
        if(x===lower) return -1;
        if(branch===0 && Math.abs(x)<Number.EPSILON/2) return x;
        const p=Math.sqrt(2*Math.E*(x-lower))*(branch===0?1:-1);
        // Avoid loss of precision where the two real branches meet.
        if(Math.abs(p)<1e-3) return -1+p*(1+p*(-1/3+p*(11/72-p*43/540)));
        const logAbs=Math.log(Math.abs(x));
        const logProduct=w=>w+Math.log(Math.abs(w));
        if(branch===-1) return bisect(Math.min(-2,2*logAbs),-1,w=>logProduct(w)<logAbs);
        if(x<0) return bisect(x>-0.25?2*x:-1,0,w=>logProduct(w)>logAbs);
        return bisect(0,Math.min(x,Math.max(1,logAbs)),w=>logProduct(w)<logAbs);
    }

    function expit(x) {
        const exponential=Math.exp(-Math.abs(x));
        return x<0?exponential/(1+exponential):1/(1+exponential);
    }

    const definitions=[
        ['erf','Error function',erf],
        ['erfc','Complementary error function',erfc],
        ['erfcx','Scaled complementary error function',erfcx],
        ['erfinv','Inverse error function',erfinv,['inverf']],
        ['erfcinv','Inverse complementary error function',erfcinv],
        ['ndtr','Standard normal cumulative distribution',ndtr,['normcdf','Phi']],
        ['ndtri','Standard normal quantile',ndtri,['norminv']],
        ['log_ndtr','Log standard normal cumulative distribution',
            x=>x<0?logErfcPositive(-x/Math.SQRT2)-Math.LN2:Math.log1p(-ndtr(-x)),['lognormcdf']],
        ['gamma','Gamma function',gamma],
        ['gammaln','Log absolute gamma',logAbsGamma,['lngamma','lgamma']],
        ['gammasgn','Sign of gamma',gammaSign],
        ['rgamma','Reciprocal gamma',x=>x<=0 && Number.isInteger(x)?0:gammaSign(x)*Math.exp(-logAbsGamma(x))],
        ['digamma','Digamma (SciPy psi; the symbol psi is a pressure unit)',digamma],
        ['beta','Beta function (a; b) for positive arguments',(a,b)=>Math.exp(logBeta(a,b)),[],2],
        ['betaln','Log beta (a; b) for positive arguments',logBeta,['lnbeta'],2],
        ['j0','Bessel J, order 0',x=>bessel(0,false,x),['J0']],
        ['j1','Bessel J, order 1',x=>bessel(1,false,x),['J1']],
        ['y0','Bessel Y, order 0 (x > 0)',x=>bessel(0,true,x),['Y0']],
        ['y1','Bessel Y, order 1 (x > 0)',x=>bessel(1,true,x),['Y1']],
        ['ellipk','Complete elliptic integral K (parameter m < 1)',m=>elliptic(m,false)],
        ['ellipe','Complete elliptic integral E (parameter m ≤ 1)',m=>elliptic(m,true)],
        ['lambertw','Lambert W (x; optional branch 0 or -1)',lambertw,[],1,2],
        ['W0','Lambert W, principal branch',x=>lambertw(x)],
        ['Wm1','Lambert W, negative real branch',x=>lambertw(x,-1)],
        ['sinc','Normalized sinc: sin(πx)/(πx)',x=>x===0?1:(sinPi(x)/Math.PI)/x],
        ['expit','Logistic sigmoid',expit,['sigmoid']],
        ['logit','Log odds (0 < p < 1)',p=>Math.log(p)-Math.log1p(-p)],
        ['log_expit','Log logistic sigmoid',x=>Math.min(x,0)-Math.log1p(Math.exp(-Math.abs(x))),['logsigmoid']],
        ['log1p','Accurate log(1 + x)',Math.log1p],
        ['expm1','Accurate exp(x) - 1',Math.expm1],
        ['exprel','Relative exponential: (exp(x) - 1)/x',x=>x===0?1:x>709?Math.exp(x-Math.log(x)):Math.expm1(x)/x],
        ['xlogy','x · ln(y), or 0 if x = 0',(x,y)=>x===0?0:x*Math.log(y),[],2],
        ['xlog1py','x · ln(1 + y), or 0 if x = 0',(x,y)=>x===0?0:x*Math.log1p(y),[],2],
        ['entr','Entropy term: -x · ln(x)',x=>x===0?0:-x*Math.log(x)],
        ['cbrt','Real cube root',Math.cbrt],
        ['exp2','Power of two',x=>2**x],
        ['exp10','Power of ten',x=>10**x]
    ];

    return Object.fromEntries(definitions.flatMap(([symbol,description,evaluate,aliases=[],minArgs=1,maxArgs=minArgs])=>
        [symbol,...aliases].map(name=>[name,{
            description:name===symbol?description:`${description} (alias of ${symbol})`,
            evaluate,minArgs,maxArgs
        }])
    ));
});
