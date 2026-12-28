import { remote } from 'webdriverio';
import type { Browser } from 'webdriverio';
import { spawn, spawnSync, ChildProcess } from 'child_process';
import { join } from 'path';
import 'dotenv/config';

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
const deviceStates = () => {
    const result = adb('devices');
    if (result.status !== 0) throw new Error(`ADB devices failed: ${result.stderr || result.stdout}`);
    return [...(result.stdout || '').matchAll(/^(\S+)\s+(device|offline|unauthorized)\s*$/gm)]
        .map((match) => ({ id: match[1], state: match[2] }));
};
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

export class MobileApp {
    driver!: Browser;
     appium?: ChildProcess;

    // ---------- Helpers ----------
   async see(selector: string) {
        const el = await this.driver.$(selector);
        await el.waitForDisplayed({ timeout: 15000 });
        return el;
    }

   async click(selector: string) {
        await (await this.see(selector)).click();
    }

    // For popups that may not appear
    async clickIfPresent(selector: string) {
        const el = await this.driver.$(selector);
        if (await el.isExisting()) await el.click();
    }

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

        await until(() => {
            readyDevice = bootedDevice();
            if (readyDevice) return true;
            if (launchError) throw new Error(`Failed to start AVD '${avd}': ${launchError.message}`);
            return false;
        }, 180000, `Emulator '${avd}' did not boot within 180 seconds. Check 'adb devices -l' and the AVD configuration.`);
        if (!readyDevice) throw new Error(`No booted Android emulator found for AVD '${avd}'.`);
        return readyDevice;
    }

    async startAppium() {
        if (await appiumUp()) return;
        this.appium = spawn(win ? 'npx.cmd' : 'npx', ['appium', '--port', String(PORT)], { stdio: 'ignore', shell: win });
        await until(appiumUp, 30000, 'Appium did not start');
    }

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

    async close() {
        await this.driver?.deleteSession().catch(console.warn);
        if (!this.appium?.pid) return;
        if (win) spawnSync('taskkill', ['/pid', String(this.appium.pid), '/T', '/F']);
        else this.appium.kill();
    }

    // ---------- Login ----------
    async handleInitialScreen() {
        await this.clickIfPresent(exact('Continue', 'English'));
        await sleep(1000);
        await this.clickIfPresent(exact('Allow', 'While using the app'));
    }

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

    // ---------- Visits ----------
    async openVisits() {
        await this.clickIfPresent(find('Visits'));
    }

    async openTodaysSchedule() {
        const title = exact("Today's Schedule");
        if (await this.driver.$(title).isDisplayed()) return;
        await this.click(`//android.widget.ImageView[@clickable="true" and ${has("Today's Schedule")}]`);
        await this.see(title);
    }
    

    async searchPatient(name: string) {
        const box = '//*[contains(@resource-id,"search")]';
        if (await this.driver.$(box).isExisting()) await this.type(box, name);
    }

    // Card must match first AND last name. Time is tried first.
    private async findVisitCard(name: string, time?: string) {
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

    async findRecentVisit(_empName: string, name: string, time?: string) {
        await this.openTodaysSchedule();
        await this.searchPatient(name);
        return Boolean(await this.findVisitCard(name, time));
    }

    async openVisit(name: string, time?: string) {
        const card = await this.findVisitCard(name, time);
        if (!card) throw new Error(`Visit not found: ${name}`);
        await card.click();
    }

    async selectTodayVisitAndClockIn(name: string, time?: string) {
        await this.openTodaysSchedule();
        await until(() => this.findVisitCard(name, time), 60000, `Visit not found: ${name}`);
        await this.openVisit(name, time);
        await this.clockIn();
    }

    // ---------- Clock in / out and visit form ----------
    async clockIn() {
        await this.click(exact('Clock In', 'CLOCK IN'));
        await this.click(exact('Confirm', 'CONFIRM'));
        await this.click(exact('OK', 'Ok'));
        
    }

async clockOut() {
    const clockOut = await this.driver.$('~CLOCK OUT');
    await clockOut.waitForDisplayed({ timeout: 30000 });

    // Let the screen settle after clock-in
    await this.driver.pause(2000);

    // Send a native Android tap
    await this.driver.execute('mobile: clickGesture', {
        elementId: clockOut.elementId,
    });

    await until(async () => {
        const mapOption = await this.driver.$('//*[@content-desc="Map" or @content-desc="MAP"]');

        if (await mapOption.isDisplayed()) {
            return true;
        }

        await sleep(2000);
        return false;

    }, 30000, 'Clock Out failed: Map option did not appear');
}


    async selectMapOption() { await this.click(exact('Map', 'MAP')); }

    async selectPlanOfCare() {
        const box = await this.driver.$(`//android.widget.CheckBox[${has('Plan of Care')}]`);
        if (!(await box.isExisting())) return this.click(exact('Plan of Care'));
        if ((await box.getAttribute('checked')) !== 'true') await box.click();
        if ((await box.getAttribute('checked')) !== 'true') throw new Error('Plan of Care not selected');
    }

    async clientVerification() {
        for (const label of ['Time Verified', 'Service Verified']) {
            await this.driver.$(find(label)).scrollIntoView();
            await this.click(find(label));
        }
    }

    async patientsSignature() { await this.swipe(find('ignature') + ' | //*[contains(@resource-id,"signature")]'); }
    async scrollToBottom() { await this.driver.$(exact('Submit', 'SUBMIT')).scrollIntoView(); }
    async submitButton() { await this.click(exact('Submit', 'SUBMIT')); }
    async okButton() { await this.clickIfPresent(exact('OK', 'Ok')); }

    async saveButton() {
        await this.driver.$(exact('Save')).scrollIntoView();
        await this.click(exact('Save'));
    }

    // ---------- Old names used by existing tests ----------
    closeDevice = () => this.close();
    connectDevice = (id?: string, path?: string) => this.connect(id, path);
    handleLanguage = () => this.handleInitialScreen();
    clickVisit = (name: string, time?: string) => this.openVisit(name, time);
    clickClockIn = () => this.clockIn();
    clickClockOut = () => this.clockOut();
}
