import { remote } from 'webdriverio';
import type { Browser } from 'webdriverio';
import { spawn, spawnSync, ChildProcess } from 'child_process';
import { join } from 'path';
import 'dotenv/config';

// Environment variables used by this module:
// ANDROID_HOME or ANDROID_SDK_ROOT - path to Android SDK
// ANDROID_AVD_NAME or ANDROID_EMULATOR_AVD_NAME or AVD_NAME - name of the emulator to start
// ANDROID_DEVICE_ID - optional, ID of the device to use (emulator or physical)
// ANDROID_APK_PATH or APP_PATH - path to the APK file to install
// ANDROID_APP_PACKAGE or APP_PACKAGE - package name of the app (if APK not provided)
// ANDROID_APP_ACTIVITY or APP_ACTIVITY - main activity of the app (if APK not provided)
// ANDROID_APP_WAIT_ACTIVITY or APP_WAIT_ACTIVITY - activity to wait for after launch (if APK not provided)
// APPIUM_HOST - optional, hostname for Appium server (default:

const env = process.env;
const win = process.platform === 'win32';
const PORT = Number(env.APPIUM_PORT || 4723);
const APK = env.ANDROID_APK_PATH || env.APP_PATH || '';
const PACKAGE = env.ANDROID_APP_PACKAGE || env.APP_PACKAGE || '';
const ACTIVITY = env.ANDROID_APP_ACTIVITY || env.APP_ACTIVITY || '';
const WAIT_ACTIVITY = env.ANDROID_APP_WAIT_ACTIVITY || env.APP_WAIT_ACTIVITY || '';
const androidHome = env.ANDROID_HOME || env.ANDROID_SDK_ROOT;
export const adbCommand = androidHome
    ? join(androidHome, 'platform-tools', win ? 'adb.exe' : 'adb')
    : win ? 'adb.exe' : 'adb';
const emulatorCommand = androidHome
    ? join(androidHome, 'emulator', win ? 'emulator.exe' : 'emulator')
    : win ? 'emulator.exe' : 'emulator';


// Selector helpers: match text or content-desc
const has = (word: string) => `(contains(@text,"${word}") or contains(@content-desc,"${word}"))`;
const find = (word: string) => `//*[${has(word)}]`;
const exact = (...words: string[]) => `//*[${words.map((w) => `@text="${w}" or @content-desc="${w}"`).join(' or ')}]`;
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));
const adb = (...args: string[]) => {
    const result = spawnSync(adbCommand, args, { encoding: 'utf8' });
    if (result.error) throw new Error(`Failed to run ADB at '${adbCommand}': ${result.error.message}`);
    return result;
};

// Get the list of connected devices and their states
const deviceStates = () => {
    const result = adb('devices');
    if (result.status !== 0) throw new Error(`ADB devices failed: ${result.stderr || result.stdout}`);
    return [...(result.stdout || '').matchAll(/^(\S+)\s+(device|offline|unauthorized)\s*$/gm)]
        .map((match) => ({ id: match[1], state: match[2] }));
};

// Get the list of connected devices that are ready for use
const devices = () => deviceStates().filter(({ state }) => state === 'device').map(({ id }) => id);
const appiumUp = () => fetch(`http://127.0.0.1:${PORT}${(env.APPIUM_PATH || '').replace(/\/$/, '')}/status`).then((r) => r.ok, () => false);

// Repeat a check every second until it is true or time runs out
async function until(check: () => unknown, ms: number, error: string) {
    const end = Date.now() + ms;
    while (!(await check())) {
        if (Date.now() > end) throw new Error(error);
        await sleep(1000);
    }
}
// Check if Appium is running and the device is connected
export class MobileApp {
    driver!: Browser;
     appium?: ChildProcess;

    // ---------- Helpers ----------
   async see(selector: string) {
        const el = await this.driver.$(selector);
        await el.waitForDisplayed({ timeout: 15000 });
        return el;
    }

    // Click an element after waiting for it to appear
   async click(selector: string) {
        await (await this.see(selector)).click();
    }

    // For popups that may not appear
    async clickIfPresent(selector: string) {
        const el = await this.driver.$(selector);
        if (await el.isExisting()) await el.click();
    }

    // Type into a field after waiting for it to appear
  async type(selector: string, value: string) {
        await this.click(selector);
        await (await this.see(selector)).setValue(value); // setValue clears first
    }

    // Draw a line across an element (from 20% to 80% of its width)
    async swipe(selector: string) {
        const el = await this.see(selector);
        const { x, y } = await el.getLocation();
        const { width, height } = await el.getSize();
        const middle = Math.round(y + height / 2);
        await this.driver.action('pointer', { parameters: { pointerType: 'touch' } })
            .move({ x: Math.round(x + width * 0.2), y: middle })
            .down().pause(100)
            .move({ x: Math.round(x + width * 0.8), y: middle - 2, duration: 300 })
            .up().perform();
    }

    // ---------- Setup ----------

    // Start the emulator and wait for it to boot. Returns the device ID.
    async startEmulator(): Promise<string> {
        const avd = env.ANDROID_AVD_NAME || env.ANDROID_EMULATOR_AVD_NAME || env.AVD_NAME || 'Pixel_6a';
        const bootedDevice = () => {
            const connected = devices();
            const candidates = env.ANDROID_DEVICE_ID
                ? [env.ANDROID_DEVICE_ID, ...connected.filter((id) => id !== env.ANDROID_DEVICE_ID)]
                : connected;
            for (const id of candidates) {
                if (connected.includes(id) &&
                    adb('-s', id, 'shell', 'getprop', 'sys.boot_completed').stdout.trim() === '1') {
                    return id;
                }
            }
            return undefined;
        };

        // If no device is booted, try to reconnect any offline devices first
        let readyDevice = bootedDevice();
        const currentStates = deviceStates();
        if (!readyDevice && !currentStates.some(({ state }) => state === 'device')) {
            if (currentStates.some(({ state }) => state === 'offline')) {
                adb('reconnect', 'offline');
                const reconnectDeadline = Date.now() + 10000;
                while (Date.now() < reconnectDeadline && devices().length === 0) await sleep(1000);
                readyDevice = bootedDevice();
            }
        }

        // If still no device is booted, start the emulator

        let launchError: Error | undefined;
        if (!readyDevice && !devices().length) {
            const emulator = spawn(emulatorCommand, ['-avd', avd, '-no-audio', '-no-snapshot-load'], {
                detached: true,
                stdio: 'ignore',
            });
            emulator.once('error', (error) => { launchError = error; });
            emulator.once('exit', (code, signal) => {
                if (code !== 0) launchError = new Error(`Emulator exited with code ${code} (signal ${signal || 'none'})`);
            });
            emulator.unref();
        }

        // Wait for the emulator to boot, or throw an error if it fails
        await until(() => {
            readyDevice = bootedDevice();
            if (readyDevice) return true;
            if (launchError) throw new Error(`Failed to start AVD '${avd}': ${launchError.message}`);
            return false;
        }, 180000, `Emulator '${avd}' did not boot within 180 seconds. Check 'adb devices -l' and the AVD configuration.`);
        if (!readyDevice) throw new Error(`No booted Android emulator found for AVD '${avd}'.`);
        return readyDevice;
    }

    // Start Appium if it is not already running

    async startAppium() {
        if (await appiumUp()) return;
        this.appium = spawn(win ? 'npx.cmd' : 'npx', ['appium', '--port', String(PORT)], { stdio: 'ignore', shell: win });
        await until(appiumUp, 30000, 'Appium did not start');
    }

    // Connect to the device and launch the app. If an APK is provided, it will be installed fresh.

    async connect(deviceId = env.ANDROID_DEVICE_ID || devices()[0], appPath = APK) {
        if (!deviceId) throw new Error('No Android device is connected.');
        if (!appPath && !(PACKAGE && ACTIVITY)) throw new Error('Set the APK path, or app package and activity.');

        // Fresh install
        if (appPath) {
            if (PACKAGE) adb('-s', deviceId, 'uninstall', PACKAGE);
            if (adb('-s', deviceId, 'install', '-r', appPath).status !== 0) throw new Error('APK installation failed');
        }

        this.driver = await remote({
            hostname: env.APPIUM_HOST || '127.0.0.1',
            port: PORT,
            path: env.APPIUM_PATH || '/',
            capabilities: {
                platformName: 'Android',
                'appium:automationName': 'UiAutomator2',
                'appium:udid': deviceId,
                'appium:autoGrantPermissions': true,
                'appium:newCommandTimeout': 300,
                'appium:adbExecTimeout': 120000,
                ...(appPath && { 'appium:app': appPath }),
                ...(PACKAGE && { 'appium:appPackage': PACKAGE }),
                ...(ACTIVITY && { 'appium:appActivity': ACTIVITY }),
                ...(WAIT_ACTIVITY && { 'appium:appWaitActivity': WAIT_ACTIVITY }),
            },
        });
        if (PACKAGE) await this.driver.activateApp(PACKAGE);
    }

    // Close the Appium session and kill the Appium process if it was started by this class

    async close() {
        await this.driver?.deleteSession().catch(console.warn);
        if (!this.appium?.pid) return;
        if (win) spawnSync('taskkill', ['/pid', String(this.appium.pid), '/T', '/F']);
        else this.appium.kill();
    }

    //----------------------------------------Login----------

    // Handle the initial screens that appear when the app is first launched
    async handleInitialScreen() {
        await this.clickIfPresent(exact('Continue', 'English'));
        await sleep(1000);
        await this.clickIfPresent(exact('Allow', 'While using the app'));
    }

    // Log in to the app with the given username and password. Throws an error if login fails.
    async login(username: string, password: string) {
        if (!username.trim() || !password.trim()) throw new Error('Username and password are required.');
        await this.type('(//android.widget.EditText)[1]', username);
        await this.type('(//android.widget.EditText)[2]', password);
        await this.driver.hideKeyboard().catch(() => {});
        await this.click(exact('Sign In', 'LOGIN', 'Login'));
        await sleep(3000);
        if (await this.driver.$(`${find('Invalid')} | ${find('incorrect')}`).isExisting()) {
            throw new Error('Invalid username or password.');
        }
    }

    //----------------------------------------Visits----------

    // Open the Visits tab if it is not already open
    async openVisits() {
        await this.clickIfPresent(find('Visits'));
    }

    // Open the "Today's Schedule" screen if it is not already open

    async openTodaysSchedule() {
        const title = exact("Today's Schedule");
        if (await this.driver.$(title).isDisplayed()) return;
        await this.click(`//android.widget.ImageView[@clickable="true" and ${has("Today's Schedule")}]`);
        await this.see(title);
    }
    
    // Open the "Map" screen if it is not already open

    async searchPatient(name: string) {
        const box = '//*[contains(@resource-id,"search")]';
        if (await this.driver.$(box).isExisting()) await this.type(box, name);
    }

    // Card must match first AND last name. Time is tried first.
    async findVisitCard(name: string, time?: string) {
        const words = name.trim().split(/\s+/);
        const match = `${has(words[0])} and ${has(words[words.length - 1])}`;
        const selectors = [`//*[${match}]`];
        if (time) selectors.unshift(`//*[${match} and ${has(time)}]`);

        for (const selector of selectors) {
            const card = await this.driver.$(selector);
            if (await card.isDisplayed().catch(() => false)) return card;
        }
        return null;
    }

    // Check if a visit exists in today's schedule. Returns true if found, false if not.

    async findRecentVisit(_empName: string, name: string, time?: string) {
        await this.openTodaysSchedule();
        await this.searchPatient(name);
        return Boolean(await this.findVisitCard(name, time));
    }

    // Open a visit card by name and optional time. Throws an error if not found.

    async openVisit(name: string, time?: string) {
        const card = await this.findVisitCard(name, time);
        if (!card) throw new Error(`Visit not found: ${name}`);
        await card.click();
    }

    // Open a visit and clock in. Throws an error if not found.
    async selectTodayVisitAndClockIn(name: string, time?: string) {
        await this.openTodaysSchedule();
        await until(() => this.findVisitCard(name, time), 60000, `Visit not found: ${name}`);
        await this.openVisit(name, time);
        await this.clockIn();
    }

    //---------------------------------End-To-End Clock In/Out flow----------

    // Clock in to the visit. Throws an error if the clock in fails.

    async clockIn() {
        await this.click(exact('Clock In', 'CLOCK IN'));
        await this.click(exact('Confirm', 'CONFIRM'));
        await this.click(exact('OK', 'Ok'));
        
    }

   // Clock out of the visit. Throws an error if the clock out fails.

async clickClockOut(): Promise<void> {
    const clockOut = await this.driver.$('~CLOCK OUT');
    await clockOut.waitForDisplayed({ timeout: 10000 });
    await clockOut.waitForEnabled({ timeout: 10000 });
    await clockOut.click();

    const confirm = await this.driver.$(exact('Confirm', 'CONFIRM'));
    await confirm.waitForDisplayed({ timeout: 10000 });
    await confirm.click();

}

      // ---------- Helpers ----------
  label(text: string) {
      return `//*[@content-desc="${text}" or @text="${text}"]`;
    }

    // Swipe from one set of coordinates to another

    async swipeCoordinates(x1: number, y1: number, x2: number, y2: number) {
        await this.driver.action('pointer', { parameters: { pointerType: 'touch' } })
            .move({ x: Math.round(x1), y: Math.round(y1) })
            .down().pause(100)
            .move({ x: Math.round(x2), y: Math.round(y2), duration: 500 })
            .up().perform();
    }

    // Tap at a specific set of coordinates. Coordinates are in pixels from the top-left corner of the screen.

    async tap(x: number, y: number) {
        await this.driver.action('pointer', { parameters: { pointerType: 'touch' } })
            .move({ x: Math.round(x), y: Math.round(y) })
            .down().pause(100).up().perform();
    }

    // Scroll down until the element is high enough on the screen
    async scrollTo(selector: string, maxY = 0.5) {
        const { width, height } = await this.driver.getWindowRect();
        for (let i = 0; i < 10; i++) {
            const [el] = await this.driver.$$(selector);
            if (el && await el.isDisplayed()) {
                const { y } = await el.getLocation();
                if (y < height * maxY) return el;
            }
            await this.swipeCoordinates(width * 0.07, height * 0.65, width * 0.07, height * 0.4);
        }
        throw new Error(`Element not found: ${selector}`);
    }


    // Select all tasks under the "Plan Of Care Tasks" heading. Scrolls to the heading first.
    async selectPlanOfCare() {
       // await this.scrollTo(this.label('Plan Of Care Tasks'), 0.4);
        const { width } = await this.driver.getWindowRect();
        const tasks = await this.driver.$$('//*[contains(@content-desc, "Personal Care") or contains(@text, "Personal Care")]');
        for (const task of tasks) {
            const { y } = await task.getLocation();
            const { height } = await task.getSize();
            await this.tap(width * 0.71, y + height / 2); // green ✓ button
        }
    }

    // Enter text in the first input field after the requested note heading.
    async typeNote(heading: string, note: string) {
    await this.scrollTo(this.label(heading));
    const field = await this.driver.$(`(//*[contains(@content-desc,"${heading}") or contains(@text,"${heading}")]/following::android.widget.EditText)[1]`);
    await field.waitForDisplayed({ timeout: 10000 });
    await field.click();
    await field.setValue(note);
    if (await this.driver.isKeyboardShown()) await this.driver.hideKeyboard();
}

    // Add a progress note under the "Progress Note" heading. Scrolls to the heading first.

    async AddProgressNote() {
    await this.typeNote('Progress Note', 'This is a test progress note.');
}

    // Add a summary note under the "Summary Note" heading. Scrolls to the heading first.
    async AddSummaryNote() {
        await this.typeNote('Summary Note', 'This is a test summary note.');
    }

    // Select the two client verification checkboxes. Scrolls to the heading first.
    async selecttheClientVerification() {
        for (const name of ['Time Verified', 'Service Verified']) {
            const selector = `//android.view.View[@content-desc="${name}"]/preceding-sibling::android.widget.CheckBox[1]`;
            await this.scrollTo(this.label(name), 0.75);
            const box = await this.driver.$(selector);
            await box.waitForDisplayed({ timeout: 10000 });
            if (await box.getAttribute('checked') !== 'true') {
                await box.click();
            }
        }
    }

    // Start and Stop are at almost the same place, under the heading
    async tapRecorderButton() {
        const title = await this.scrollTo(this.label('Voice Recording'), 0.6);
        const { width } = await this.driver.getWindowRect();
        const { y } = await title.getLocation();
        const { height } = await title.getSize();
        await this.tap(width * 0.81, y + height / 2 + width * 0.1);
    }

    // Record a voice note under the "Voice Recording" heading.
    async VoiceRecording() {
        await this.tapRecorderButton();
        await this.driver.pause(1000);

        const allow = await this.driver.$('id=com.android.permissioncontroller:id/permission_allow_foreground_only_button');
        if (await allow.isExisting()) {
            await allow.click();
            await this.tapRecorderButton();
        }

        await this.driver.pause(3000);
        await this.tapRecorderButton();
    }
    // Draw a signature in the "Draw Signature" box. Scrolls to the heading first.

    async patientsSignature() {
    const heading = await this.scrollTo('//*[contains(@content-desc, "Draw Signature") or contains(@text, "Draw Signature")]', 0.6);
    const { width } = await this.driver.getWindowRect();
    const { y } = await heading.getLocation();
    const { height } = await heading.getSize();
    const lineY = y + height / 2 + width * 0.26; // middle of the grey box

    //Mitesh : [x, y] as % of screen width, y measured from lineY
 const name = [
    
    [[15,-3], [15,5], [20,-9], [25,5], [25,-3]],                    // M
    [[32,-3], [32,5]], [[32,-7], [32,-6]],                          // i
    [[40,-7], [40,5], [43,5]],                                      // t
    [[48,1], [55,1], [54,-2], [50,-3], [48,1], [49,4], [55,5]],     // e
    [[65,-2], [61,-3], [58,-1], [62,1], [65,3], [62,5], [58,4]],    // s
    [[72,-9], [72,5], [72,0], [75,-3], [79,-2], [79,5]],];          // h

    for (const stroke of name) {
        const [start, ...rest] = stroke.map(([px, py]) => ({
            x: Math.round(width * px / 100),
            y: Math.round(lineY + width * py / 100),
        }));

        await this.driver.performActions([{
            type: 'pointer',
            id: 'finger1',
            parameters: { pointerType: 'touch' },
            actions: [
                { type: 'pointerMove', duration: 0, x: start.x, y: start.y },
                { type: 'pointerDown', button: 0 },
                { type: 'pause', duration: 100 },
                ...rest.map(p => ({ type: 'pointerMove', duration: 150, x: p.x, y: p.y })),
                { type: 'pointerUp', button: 0 },
            ],
        }]);
        await this.driver.releaseActions();
        await this.driver.pause(200);
    }
}

    // Click the "Save" button and handle the confirmation popup if it appears
    async SaveButton() {
        const save = await this.driver.$(this.label('Save'));
        await save.click();

        const ok = await this.driver.$(this.label('Ok'));
        try {
            await ok.waitForDisplayed({ timeout: 15000 });
            await ok.click();
        } catch { /* popup does not always appear */ }
    }
}
