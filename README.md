# Machine Reader

Machine Reader collects test results from lab machines automatically and shows them on a web page.

This guide explains what it is, how to install it on a new computer, and how to connect the machine.

## Why we built it

Our diagnostic center has many test machines. Typing each result by hand is slow and can cause mistakes. Machine Reader reads the result directly from the machine through a cable and saves it.

It is a standalone system with its own database. It does not connect to the LIS.

## What it does

- Reads results as soon as the machine sends them.
- Shows them on a web page, with high and low values marked as the machine marked them.
- Searches by patient ID, machine or date.
- Opens each result on its own page, which can be printed.
- Shows whether each machine is connected.
- Keeps control samples apart from patients and marks each one **Pass** or **Fail** against the range you enter.
- Saves every calibration, with the slope of each electrode and how much it changed.
- Marks a result **Needs review** if the ID is missing, a value is unreadable, or the message was cut off. It never guesses a value.

**Supported now:**

- Sensacore electrolyte analyzers (ST-200 family), reading Na, K, iCa, Cl, Li and pH, and the patient name, age and gender on models that send them.
- Beckman Coulter UniCel DxI (600 and 800) and Access 2, reading every test the machine sends. Not for machines that are part of a DxC workstation.

**Not included yet:** login, normal ranges, lab logo on printouts, and other machine types.

**Test status:** patient results have been read from a real machine. The DxI and Access 2 reader has been tested only with a simulated machine and the examples in Beckman's PDF. Compare the first ones with the machine's own screen or printout before relying on them.

## How it works

```
Sensacore machine --cable--> Computer (Machine Reader + MySQL) --> Browser
```

The computer connected to the machine must run Machine Reader. Internet is needed only for installation.

## Install on a new computer

### 1. Install these programs

| Program | Version | Where |
| --- | --- | --- |
| Node.js | 20.19 or later in version 20, or 22.12 or later | https://nodejs.org |
| MySQL Server | 5.7 or later | https://dev.mysql.com/downloads/ |
| CP210x driver (USB cable only) | Latest | https://www.silabs.com/developers/usb-to-uart-bridge-vcp-drivers |

Remember the MySQL password and port you choose. The usual port is 3306.

### 2. Get the project

Install Git from https://git-scm.com, then open Command Prompt and run this with your own repository address:

```
git clone YOUR-REPOSITORY-URL MachineReader
cd MachineReader
```

Git does not include passwords (`backend/.env`) or results. Results already saved stay in the old computer's MySQL.

To get newer code later, stop Machine Reader, then run these and start it again:

```
git pull
cd backend
npm install
npm run db:init
cd ../web
npm install
npm run build
```

### 3. Enter the database details

In the `backend` folder, copy `.env.example`, name the copy `.env`, and edit it:

```
PORT=5000
DB_HOST=127.0.0.1
DB_PORT=3306
DB_USER=root
DB_PASSWORD=your MySQL password
DB_NAME=machine_reader
```

If the password contains `#` or spaces, put it in double quotes.

### 4. Install and build

The project has two separate parts: `backend` (Node.js) and `web` (React). Each has its own `npm install`.

Open Command Prompt in the `MachineReader` folder and run these one at a time:

```
cd backend
npm install
npm run db:init
cd ../web
npm install
npm run build
```

`db:init` should say `Database "machine_reader" is ready.` It never deletes data, so it is safe to run again.

### 5. Start it

In the `backend` folder, run:

```
npm start
```

This also serves the web page built in step 4. Open http://localhost:5000 in the browser. Keep the Command Prompt window open; closing it stops Machine Reader.

## Connect the Sensacore machine

1. Connect the cable: USB (printer type, up to 5 metres) or RS-232 null-modem.
2. Find the port name. On Windows, open **Device Manager > Ports (COM & LPT)**, for example `COM5`. On a Mac, run `ls /dev/cu.*` in Terminal before and after plugging in the cable; the new name is the port, for example `/dev/cu.usbserial-0001`.
3. Close HyperTerminal and any other program using that port. Only one program can use it at a time.
4. In Machine Reader, open **Machines > Add machine**.
5. Enter a name, choose **Sensacore** as the machine type, enter the port, and save.
6. Wait for **Connected**. This only means the port opened.
7. Click **Live data** and run a sample. Text appearing there proves the machine is sending.
8. Open **Results** and compare the values with the machine.

The serial settings are built in: 9600 baud, 8 data bits, no parity, 1 stop bit, no flow control.

## Connect a Beckman DxI 800, DxI 600 or Access 2

The machine has one LIS port. **If a cable is already connected to it, do not unplug it.** Another system is using it, and would stop receiving results.

1. Connect a null-modem RS-232 cable from the COM2 port on the back of the machine's PC to this computer. Only pins 2, 3 and 5 should be wired.
2. In the machine's LIS setup, use 9600 baud and turn **Host Query** off. Machine Reader does not send test orders. **Send Mode: By Sample Container** keeps all tests of a sample together.
3. In Machine Reader, open **Machines > Add machine**, choose **Beckman DxI / Access 2** and enter the port.
4. Run a sample, watch **Live data**, and compare the result with the machine.

The machine sends the sample ID and, if entered, the patient ID. It does not send the patient name. Warnings such as "calibration has expired" mark the result **Needs review**.

Beckman's document describes no calibration report, so calibrations are not expected on the **Calibration** page. It does not say how control results are sent. If they arrive like patient samples, set up a control with the same sample ID.

## Controls and calibration

A **control** is a sample with known values. Run it before patient samples to check that the machine is correct.

1. Open **Controls > Set up control**. Enter an ID, the lot number, and the low and high limits from the sheet that came with the control.
2. On the machine, enter that ID as the **PATIENT ID** and run the control.
3. The result appears on the **Controls** page as **Pass**, **Fail** or **Needs review**, not in patient results.

IDs `QC`, `QC1`, `QC2` and so on (up to three digits) are always treated as controls. If the machine only accepts numbers, choose a number that no patient will ever have. For a new lot, use **Edit range or lot**; earlier controls keep their old range.

**Calibration** is done by the machine itself. Machine Reader cannot start it, but saves each report on the **Calibration** page. It does not decide if a calibration passed; check that on the machine.

## Daily use

1. Run `npm start` in the `backend` folder **before** testing samples.
2. On the machine, enter the sample ID as the **PATIENT ID** for every sample. It is the only thing that links a result to a patient.
3. Watch results arrive on the **Results** page.
4. Check everything under **Needs review** against the machine.

**Important:** the machine sends each result by itself only once. Results sent while Machine Reader is closed, or while the computer is asleep, are not captured. On models that keep stored results, send them again from the machine's stored results menu. Turn off sleep in Windows power settings.

If only MySQL stops, results are kept in `backend/data` and saved when MySQL returns. Do not delete that folder.

## Problems and fixes

| Problem | What to do |
| --- | --- |
| `Database setup failed` | Check that MySQL is running, and check the port and password in `backend/.env`. |
| No COM port in Device Manager | Check the cable and install the CP210x driver. |
| Disconnected, "Access denied" | Another program is using the port. Close HyperTerminal. |
| Disconnected, "File not found" | The COM number is wrong or the cable is unplugged. Check Device Manager. |
| Connected, but Live data is empty | Run a sample. If using RS-232, check that the cable is a null-modem cable. |
| Live data shows strange characters | Check the cable, and that the machine type is correct. |
| Text in Live data, but no result | Electrode readings in mV are not results. If it was a sample, control or calibration, keep a copy of the text so the reader can be corrected. |
| New results stay "waiting for the database" after an update | Run `npm run db:init` in `backend`, which adds the new tables. |
| Live data shows "Not understood" | The baud rate is probably different. Set the machine to 9600. |
| Live data shows "Check the cable" | The machine is not receiving our replies. Check that the cable is null-modem and pins 2 and 3 are both connected. |
| "No patient ID was sent" | Enter the ID on the machine before running the sample. |
| `address already in use` | Machine Reader is already running, or change `PORT` in `backend/.env`. |

## Safety

- There is no login, so the app opens only on the computer it runs on. Add a login before allowing access from other computers.
- The database holds patient results. Back it up regularly. This command asks for the MySQL password:

  ```
  mysqldump -u root -p -P 3306 machine_reader > backup.sql
  ```

## For developers

Built with React (Vite), Node.js (Express) and MySQL.

- Development uses two terminals: `npm run dev` in `backend` (port 5000), and `npm run dev` in `web`. Open http://localhost:5173.
- `npm test` in `backend`: tests for reading the machine's data and for the connection.
- `npm run demo:add` and `npm run demo:remove` in `backend`: add or delete sample results. Remove them before real use.
- `web/src/pages`: web pages.
- `backend/src/drivers`: one file per machine type. Add a new machine here and list it in `index.js`.
- `backend/src/connection.js`: opens the COM port and reconnects.
- `backend/src/store.js`: saves results.
- `backend/db/schema.sql`: database tables.
