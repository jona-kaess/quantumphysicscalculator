// English is the static fallback. Only an explicit choice overrides it.
(() => {
    'use strict';
    const storageKey='physics-calculator-landing-language-v1';
    // These translations are trusted local markup, never user-provided HTML.
    const german={
        title:'Physics Calc — Mehr Physik, weniger Nachschlagen',
        description:'Dein Taschenrechner für Physik: mit eingebauten Konstanten rechnen und Einheiten direkt in derselben Formel umrechnen.',
        skip:'Zum Inhalt',
        navigation:'Hauptnavigation',
        guide:'Anleitung',
        heroTitle:'Weniger <span>Konstanten</span> nachschlagen.',
        heroDescription:'Konstante suchen, Wert abtippen, Einheiten umrechnen und Zehnerpotenzen prüfen. Oder die ganze Rechnung einfach einmal eingeben.',
        open:'Rechner öffnen <span aria-hidden="true">↗</span>',
        tryLink:'Beispiel ausprobieren <span aria-hidden="true">↓</span>',
        demoTitle:'Probier eine Rechnung aus',
        samples:'Beispiele',
        unitsTab:'Einheiten umrechnen',
        constantsTab:'Konstante einsetzen',
        expression:'Ausdruck',
        photon:'Photonenenergie',
        photonResult:'≈ 2,33053 <span>eV</span>',
        thermal:'Thermische Energie',
        thermalResult:'≈ 25,852 <span>meV</span>',
        custom:'Öffne deinen Ausdruck im Rechner, um das Ergebnis zu sehen.',
        continue:'Im Rechner weiterrechnen <span aria-hidden="true">↗</span>',
        workflowTitle:'Zwei Umwege weniger',
        constantsTitle:'Name statt Zahlenkolonne.',
        constantsText:'Du musst die Boltzmann-Konstante nicht nachschlagen und ihren Exponenten abtippen. Schreib <code>k_B * 300 K</code>; der Rechner kennt <code>k_B</code>.',
        unitsTitle:'Einheiten bleiben in der Formel.',
        unitsText:'Statt Kilometer und Stunden von Hand umzurechnen, schreib <code>120 km / (2 hr) eq m/s</code>. Der Rechner prüft die Dimensionen und rechnet das Ergebnis um.',
        reassurance:'Ohne Konto. Nach dem ersten Besuch auch offline.'
    };
    const properties=[
        {key:'data-i18n',attribute:null},
        {key:'data-i18n-aria-label',attribute:'aria-label'},
        {key:'data-i18n-content',attribute:'content'}
    ];
    const entries=properties.flatMap(({key,attribute})=>[...document.querySelectorAll(`[${key}]`)].map(element=>({
        element,key:element.getAttribute(key),attribute,
        english:attribute?element.getAttribute(attribute):element.innerHTML
    })));
    const control=document.getElementById('landing-language');
    function applyLanguage(language) {
        const selected=language==='de'?'de':'en';
        for(const entry of entries) {
            const value=selected==='de'?german[entry.key]??entry.english:entry.english;
            if(entry.attribute) entry.element.setAttribute(entry.attribute,value);
            else entry.element.innerHTML=value;
        }
        document.documentElement.lang=selected;
        control.value=selected;
        control.setAttribute('aria-label',selected==='de'?'Seitensprache':'Page language');
    }
    let initialLanguage='en';
    try {if(localStorage.getItem(storageKey)==='de') initialLanguage='de';} catch { /* English also works without storage. */ }
    applyLanguage(initialLanguage);
    document.getElementById('language-control').hidden=false;
    control.addEventListener('change',()=>{
        applyLanguage(control.value);
        try {localStorage.setItem(storageKey,control.value);} catch { /* Switching still works without storage. */ }
    });

    const expression=document.getElementById('demo-expression');
    const examples={units:expression.defaultValue,constants:'k_B * 300 K eq meV'};
    const presetGroup=document.getElementById('demo-presets');
    const presetButtons=[...presetGroup.querySelectorAll('[data-demo]')];
    const previews=[...document.querySelectorAll('[data-preview]')];
    function updatePreview() {
        const selected=Object.keys(examples).find(name=>examples[name]===expression.value.trim());
        for(const button of presetButtons) button.setAttribute('aria-pressed',String(button.dataset.demo===selected));
        for(const preview of previews) preview.hidden=preview.dataset.preview!==selected;
        document.getElementById('demo-custom').hidden=!!selected;
    }
    for(const button of presetButtons) {
        button.addEventListener('click',()=>{
            expression.value=examples[button.dataset.demo];
            updatePreview();
        });
    }
    expression.form.addEventListener('submit',event=>{
        event.preventDefault();
        const calculator=new URL(expression.form.action);
        calculator.hash=new URLSearchParams({expression:expression.value.trim()}).toString();
        location.assign(calculator);
    });
    expression.addEventListener('input',updatePreview);
    window.addEventListener('pageshow',updatePreview);
    updatePreview();
    presetGroup.hidden=false;
})();
