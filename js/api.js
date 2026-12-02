// Verbindung zum Hauptprozess (GitHub, Speicher, Fenster).
export const api = (method, ...args) => window.nexis.invoke(method, ...args);
export const onEvent = (cb) => window.nexis.on(cb);
