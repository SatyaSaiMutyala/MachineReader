// Receiving side of ASTM E1381 (framing, checksums, replies) and E1394 (records and fields).
// Shared by machines that use this standard.
const STX = 0x02;
const ETX = 0x03;
const EOT = 0x04;
const ENQ = 0x05;
const ACK = 0x06;
const LF = 0x0a;
const NAK = 0x15;
const ETB = 0x17;
const MAX_FRAME = 2000; // the standard allows 247
const MAX_NOISE = 100;

export class AstmReceiver {
  #inSession = false;
  #frame = null; // bytes since STX
  #lastNumber = null; // number of the last accepted frame
  #partial = ''; // record continued in the next frame
  #records = [];
  #gotFrame = false;
  #noise = '';

  // onMessage must have stored the message when it returns: the machine forgets it once we reply.
  constructor({ write, onMessage, onLine }) {
    this.write = write;
    this.onMessage = onMessage;
    this.onLine = onLine;
  }

  get busy() {
    return this.#inSession || this.#noise !== '';
  }

  push(chunk) {
    for (const byte of chunk) this.#byte(byte);
  }

  // Called when the machine goes quiet or disconnects. It keeps an unfinished message and repeats it.
  flush() {
    this.#endNoise();
    this.#endSession();
  }

  #byte(byte) {
    if (byte === ENQ) {
      this.flush();
      this.#inSession = true;
      this.write(ACK);
    } else if (!this.#inSession) {
      this.#addNoise(byte);
    } else if (byte === EOT) {
      this.#endSession();
    } else if (byte === STX) {
      this.#frame = [];
    } else if (this.#frame) {
      this.#frame.push(byte);
      if (byte === LF || this.#frame.length > MAX_FRAME) {
        const frame = this.#frame;
        this.#frame = null;
        this.write(this.#accept(frame) ? ACK : NAK);
      }
    }
  }

  // Frame: number, text, ETX or ETB, two checksum digits, CR, LF.
  #accept(frame) {
    this.#gotFrame = true;
    const end = frame.findIndex((byte) => byte === ETX || byte === ETB);
    const sum = frame.slice(0, end + 1).reduce((total, byte) => total + byte, 0) % 256;
    const sent = String.fromCharCode(...frame.slice(end + 1, end + 3));
    if (end < 1 || sent.toUpperCase() !== sum.toString(16).toUpperCase().padStart(2, '0')) {
      this.onLine('[Damaged data. Asked the machine to send it again.]');
      return false;
    }
    const number = frame[0] - 0x30;
    if (this.#lastNumber !== null && number === this.#lastNumber) return true; // our reply was lost
    if (number !== ((this.#lastNumber ?? 0) + 1) % 8) {
      this.onLine('[Data arrived out of order. Asked the machine to send it again.]');
      return false;
    }
    this.#lastNumber = number;
    this.#partial += Buffer.from(frame.slice(1, end)).toString('latin1');
    if (frame[end] === ETX) {
      const text = this.#partial;
      this.#partial = '';
      for (const record of text.split('\r')) if (record) this.#record(record);
    }
    return true;
  }

  #record(record) {
    this.onLine(record);
    if (record[0] === 'H') {
      this.#dropUnfinished();
      this.#records = [];
    }
    this.#records.push(record);
    if (record[0] === 'L') {
      const records = this.#records;
      this.#records = [];
      this.onMessage(records);
    }
  }

  #dropUnfinished() {
    if (this.#records.length || this.#partial) {
      this.onLine('[The message was not finished, so it was not saved. The machine should send it again.]');
    }
  }

  #endSession() {
    if (this.#inSession && !this.#gotFrame) {
      this.onLine('[The machine asked to send, but no data followed. Check the cable.]');
    }
    this.#dropUnfinished();
    this.#inSession = false;
    this.#gotFrame = false;
    this.#frame = null;
    this.#lastNumber = null;
    this.#partial = '';
    this.#records = [];
  }

  // Shown on the Live data page, because it usually means wrong settings.
  #addNoise(byte) {
    if (byte === LF || this.#noise.length >= MAX_NOISE) this.#endNoise();
    else if (byte >= 0x20) this.#noise += byte < 0x7f ? String.fromCharCode(byte) : '\uFFFD';
  }

  #endNoise() {
    if (this.#noise) this.onLine(`[Not understood] ${this.#noise}`);
    this.#noise = '';
  }
}

// Returns get(record, field, component) for a message. The header record defines the separators,
// and a separator inside a value is wrapped in the escape character, for example &|&.
export function fieldReader(header) {
  const [, field, repeat, component, escape] = header;
  const separators = [field, repeat, component, escape];
  const split = (text, separator) => {
    const parts = [''];
    for (let i = 0; i < text.length; i++) {
      if (text[i] === escape && text[i + 2] === escape && separators.includes(text[i + 1])) {
        parts[parts.length - 1] += text.slice(i, i + 3);
        i += 2;
      } else if (text[i] === separator) parts.push('');
      else parts[parts.length - 1] += text[i];
    }
    return parts;
  };
  const plain = (text) => {
    let result = '';
    for (let i = 0; i < text.length; i++) {
      if (text[i] === escape && text[i + 2] === escape && separators.includes(text[i + 1])) {
        result += text[i + 1];
        i += 2;
      } else result += text[i];
    }
    return result.trim();
  };
  const get = (record, index, part = 0) => plain(split(split(record, field)[index] ?? '', component)[part] ?? '');
  const getRepeats = (record, index, part) => split(split(record, field)[index] ?? '', repeat)
    .map((text) => plain(split(text, component)[part] ?? '')).filter(Boolean);
  return { get, getRepeats };
}
