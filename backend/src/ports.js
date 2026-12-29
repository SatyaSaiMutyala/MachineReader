// On a Mac each port appears as both tty.* and cu.*. Programs that start the
// connection should use cu.*, and one spelling keeps the "already used" check reliable.
export function normalizePort(path) {
  if (/^com\d+$/i.test(path)) return path.toUpperCase();
  return path.replace(/^\/dev\/tty\./, '/dev/cu.');
}

// Windows (COM3), Mac (/dev/cu.usbserial-0001) or Linux (/dev/ttyUSB0).
export const isPort = (path) => /^(COM\d{1,3}|\/dev\/(cu\.|tty)[\w.-]+)$/.test(path);
