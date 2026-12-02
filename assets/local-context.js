/* Exact data payload; assembled from local classic scripts. No fetch or modules. */
window.LOCAL_CONTEXT=JSON.parse(pako.inflate(Uint8Array.from(atob(window.__atlasParts.context.join("")),c=>c.charCodeAt(0)),{to:"string"}));delete window.__atlasParts.context;
