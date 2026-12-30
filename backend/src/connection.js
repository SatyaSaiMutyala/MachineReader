import { SerialPort } from 'serialport';

const RETRY_MS = 5000;
const IDLE_MS = 30000;
const CALIBRATION_IDLE_MS = 10 * 60000;
const MAX_LINES = 500;

// Keeps one machine's serial port open, reconnecting after errors or unplugging.
export class Connection {
  status = 'connecting';
  error = null;
  lines = [];
  #port = null;
  #stopped = false;
  #timer = null;
  #idle = null;

  constructor({
    path, driver, onResult, onCalibration, Port = SerialPort,
    retryMs = RETRY_MS, idleMs = IDLE_MS, calibrationIdleMs = CALIBRATION_IDLE_MS,
  }) {
    this.path = path;
    this.driver = driver;
    this.Port = Port;
    this.retryMs = retryMs;
    this.idleMs = idleMs;
    this.calibrationIdleMs = calibrationIdleMs;
    this.parser = new driver.Parser({
      onResult,
      onCalibration,
      // Machines that wait for a reply before sending more.
      write: (byte) => {
        if (this.#port?.isOpen) this.#port.write(Buffer.from([byte]));
      },
      onLine: (text) => {
        this.lines.push({ at: new Date().toISOString(), text });
        if (this.lines.length > MAX_LINES) this.lines.shift();
      },
    });
    this.#open();
  }

  #open() {
    const port = new this.Port({ path: this.path, ...this.driver.serial, autoOpen: false });
    this.#port = port;
    port.on('data', (chunk) => {
      this.parser.push(chunk);
      clearTimeout(this.#idle);
      if (this.parser.busy) {
        const wait = this.parser.calibrating ? this.calibrationIdleMs : this.idleMs;
        this.#idle = setTimeout(() => this.parser.flush(), wait);
      }
    });
    port.on('error', (err) => {
      this.error = err.message;
    });
    port.on('close', () => this.#lost(this.error || 'Disconnected'));
    port.open((err) => {
      if (err) return this.#lost(err.message);
      if (this.#stopped) return port.close(() => {});
      this.status = 'connected';
      this.error = null;
    });
  }

  #lost(message) {
    clearTimeout(this.#idle);
    this.parser.flush();
    if (this.#stopped) return;
    this.status = 'disconnected';
    this.error = message;
    clearTimeout(this.#timer);
    this.#timer = setTimeout(() => this.#open(), this.retryMs);
  }

  async stop() {
    this.#stopped = true;
    clearTimeout(this.#timer);
    clearTimeout(this.#idle);
    this.parser.flush();
    if (this.#port?.isOpen) await new Promise((resolve) => this.#port.close(resolve));
  }
}
