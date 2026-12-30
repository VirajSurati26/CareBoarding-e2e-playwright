import { execFileSync } from 'child_process';
import { test, expect, Page } from '@playwright/test';
import { BasePage } from '@/pageObjects/BaseClass/BasePage';
import { TEST_USERS, URLS } from '@/data/testData/testData';
import { ChangeEntity } from '@/pageObjects/BaseClass/ChangeEntity';
import { Employee } from '@/pageObjects/Employee/Reguler_Visit_Create_Employee';
import { IDDVisitCreation } from '@/pageObjects/Employee/IDD_Visit_Creation';
import { LoginPage } from '@/pageObjects/BaseClass/LoginPage';
import { adbCommand, MobileApp } from '@/pageObjects/IntegratedWebMobileApp/IntegratedWebMobileClock_In_Out';

// "Smith, John (P123)" -> "John Smith"
const cleanName = (text: string): string => {
    const [last, ...first] = text.split('(')[0].split(',').map((part) => part.trim());
    return [...first, last].join(' ');
};

// "14:05" -> "2:05 PM"
const to12Hour = (time: string): string => {
    const [hours, minutes] = time.split(':');
    const h = Number(hours);
    return `${h % 12 || 12}:${minutes} ${h >= 12 ? 'PM' : 'AM'}`;
};

// Close any emulator left over from an earlier run
async function closeOldEmulators() {
    const ids = execFileSync(adbCommand, ['devices']).toString().match(/emulator-\d+/g) ?? [];

    for (const id of ids) {
        try {
            execFileSync(adbCommand, ['-s', id, 'emu', 'kill'], { timeout: 10000 });
        } catch {
            console.warn(`Could not close ${id}. Close it manually.`);
        }
    }

    // Give the emulator time to shut down
    if (ids.length) await new Promise((resolve) => setTimeout(resolve, 5000));
}

// Log in on the web and choose the entity
async function loginToWeb(page: Page) {
    const loginPage = new LoginPage(page);
    const changeEntity = new ChangeEntity(page);

    await new BasePage(page).maximizeWindow();
    await loginPage.goto(URLS.LOGIN);
    await loginPage.login(TEST_USERS.ADMIN_USER.username, TEST_USERS.ADMIN_USER.password);
    await changeEntity.selectEntity('Pennsylvania (PA)');
    await changeEntity.selectAreYouSureConfirmButton();
    await expect.poll(() => page.url()).toContain(URLS.DASHBOARD);
}

// Create today's visit and return what the mobile app needs to find it
async function createVisit(page: Page) {
    const employee = new Employee(page);

    await employee.SearchEmployeePatientorPayer();
    await page.waitForTimeout(3000);
    await employee.clickCalendarButton();
    await employee.selectCurrentDate();
    const { startTime } = await employee.generateVisitAtRandomTime();
    const patient = await employee.selectPatientByIndex(0);
    //await new IDDVisitCreation(page).click_Non_IDD_VisitOption();
    await employee.selectPayRateByIndex(1);
    await employee.selectPOC('TESTING (671268)');
    await employee.selectServiceCode('G0156 U7');
    await employee.clickCreateButton();
    await employee.clickOKButtonandPrintValidationMessage();

    return { patientName: cleanName(patient), startTime: to12Hour(startTime) };
}

// Clock in and clock out of the visit on the mobile app
async function clockInAndOut(patientName: string, startTime: string) {
    const app = new MobileApp();

    try {
        // Close old emulators, then start the device and open the app
        await closeOldEmulators();
        const deviceId = await app.startEmulator();
        await app.startAppium();
        await app.connect(deviceId);
        await app.handleInitialScreen();
        await app.login(TEST_USERS.MOBILE_USER.username, TEST_USERS.MOBILE_USER.password);
        // This helper opens the selected visit and clocks in.
        await app.selectTodayVisitAndClockIn(patientName, startTime);
        // Clock out and fill in the details
        await test.step('Click Clock Out', () => app.clickClockOut());
        await test.step('Select plan of care', () => app.selectPlanOfCare());
        await test.step('Select service code', () => app.AddProgressNote());
        await test.step('Patient signature', () => app.AddSummaryNote());
        await test.step('Select client verification', () => app.selecttheClientVerification());
        await test.step('Voice recording', () => app.VoiceRecording());
        await test.step('patientsSignature', () => app.patientsSignature());
        await test.step('Submit', () => app.SaveButton());
        
    } finally {
        await app.close();
    }
}

test('Create visit on web, then clock in and out on mobile', async ({ page }) => {
    test.setTimeout(600000); // emulator start and APK install are slow

    // Fail early, before creating any data
    expect(process.env.ANDROID_APK_PATH, 'Add ANDROID_APK_PATH to .env').toBeTruthy();

    await loginToWeb(page);
    const { patientName, startTime } = await createVisit(page);
    await clockInAndOut(patientName, startTime);
});