const CACHE='physics-calculator-f14dc859540d';
const SCIPY_CACHE='physics-scipy-314.0.8';
const SCIPY_RUNTIME=new URL('assets/vendor/pyodide/314.0.8/',self.registration.scope).href;
const CORE=['scipy.html','assets/css/scipy.css','assets/js/scipy-workspace.js','assets/js/scipy-worker.js','assets/js/landing.js','landing.html','assets/css/landing.css','assets/js/settings.js','assets/logo.svg','assets/icon-maskable-512.png','./','index.html','guide.html','manifest.webmanifest','assets/icon-192.png','assets/icon-512.png','assets/images/guide-expression.png','assets/images/guide-conversion.png','assets/images/guide-fraction.png','assets/images/guide-variable.png','assets/css/styles.css','assets/js/special-functions.js','assets/js/physics-engine.js','assets/js/scipy-constants.js','assets/js/calculator.js','assets/js/pwa.js',"assets/js/math-editor.js","assets/vendor/mathlive/fonts/KaTeX_AMS-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Caligraphic-Bold.woff2","assets/vendor/mathlive/fonts/KaTeX_Caligraphic-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Fraktur-Bold.woff2","assets/vendor/mathlive/fonts/KaTeX_Fraktur-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Main-Bold.woff2","assets/vendor/mathlive/fonts/KaTeX_Main-BoldItalic.woff2","assets/vendor/mathlive/fonts/KaTeX_Main-Italic.woff2","assets/vendor/mathlive/fonts/KaTeX_Main-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Math-BoldItalic.woff2","assets/vendor/mathlive/fonts/KaTeX_Math-Italic.woff2","assets/vendor/mathlive/fonts/KaTeX_SansSerif-Bold.woff2","assets/vendor/mathlive/fonts/KaTeX_SansSerif-Italic.woff2","assets/vendor/mathlive/fonts/KaTeX_SansSerif-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Script-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Size1-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Size2-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Size3-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Size4-Regular.woff2","assets/vendor/mathlive/fonts/KaTeX_Typewriter-Regular.woff2","assets/vendor/mathlive/mathlive.min.js","assets/vendor/mathlive/mathlive-static.css"];
self.addEventListener('install',event=>event.waitUntil(caches.open(CACHE).then(cache=>cache.addAll(CORE)).then(()=>self.skipWaiting())));
self.addEventListener('activate',event=>{
    event.waitUntil(caches.keys().then(keys=>Promise.all(keys
        .filter(key=>(key.startsWith('physics-calculator-') && key!==CACHE) ||
            (key.startsWith('physics-scipy-') && key!==SCIPY_CACHE))
        .map(key=>caches.delete(key)))).then(()=>self.clients.claim()));
});
async function fetchScipyRuntime(request) {
    const cache=await caches.open(SCIPY_CACHE).catch(()=>null);
    const cached=await cache?.match(request,{ignoreSearch:true}).catch(()=>undefined);
    if(cached) return cached;
    const response=await fetch(request);
    if(response.ok && cache) await cache.put(request,response.clone()).catch(()=>{});
    return response;
}
self.addEventListener('fetch',event=>{
    const {request}=event;
    if(request.method!=='GET') return;
    if(request.url.startsWith(SCIPY_RUNTIME)) {
        event.respondWith(fetchScipyRuntime(request));
        return;
    }
    event.respondWith(fetch(request).then(response=>{
        if(response.ok && new URL(request.url).origin===self.location.origin) {
            const copy=response.clone();
            caches.open(CACHE).then(cache=>cache.put(request,copy));
        }
        return response;
    }).catch(()=>caches.match(request,{ignoreSearch:true})));
});
