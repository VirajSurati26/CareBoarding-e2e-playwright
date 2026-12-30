import { test, expect, Page } from '@playwright/test';
import { LoginPage } from '@/pageObjects/BaseClass/LoginPage';
import { ChangeEntity } from '@/pageObjects/BaseClass/ChangeEntity';
import { Employee } from '@/pageObjects/Employee/Past_Visit_Create_TimeSheet';
import { MobileApp } from '@/pageObjects/IntegratedWebMobileApp/IntegratedWebMobile_Fill_TimeSheet';
import { TEST_USERS, URLS } from '@/data/testData/testData';

test('Verify Web Visit in Mobile', async ({ page }) => {
  test.setTimeout(600000);
  const appPath = process.env.ANDROID_APK_PATH || process.env.APP_PATH;
  if (!appPath) {
    throw new Error('Set ANDROID_APK_PATH or APP_PATH before running the mobile test.');
  }
  if (!TEST_USERS.MOBILE_USER.username || !TEST_USERS.MOBILE_USER.password) {
    throw new Error('Set MOBILE_USER_USERNAME and MOBILE_USER_PASSWORD in .env before running the mobile test.');
  }

  // Login
  await loginAndSelectEntity(page);

  // Create Timesheet
  const employee = new Employee(page);
  await employee.maximizeWindow();
  await employee.SearchEmployeePatientorPayer();
  await employee.clickCalendarButton();
  await employee.selectCurrentDate();
  const patient = await employee.selectPatientByIndex(0);
  expect(patient).toBeTruthy();
  const { startTime } = await employee.generatePastVisitTime();
  await employee.selectPayRateByIndex(1);
  await employee.selectPOC('TESTING (671268)');
  await employee.selectServiceCode('G0156 U7');
  await employee.clickCreateButton();
  await employee.clickOKButtonandPrintValidationMessage();

  const app = new MobileApp();
  try {
    const deviceId = await app.startEmulator();
    await app.startAppium();
    await app.connect(deviceId, appPath);
    await app.handleInitialScreen();
    await app.login(TEST_USERS.MOBILE_USER.username, TEST_USERS.MOBILE_USER.password);
    await app.openVisits();
    await app.clickVisit(normalizeName(patient));
    await app.clientVerification();
    await app.patientsSignature();
    await app.saveButton();
    await app.okButton();
  } finally {
    await app.closeDevice();
  }
});

async function loginAndSelectEntity(page: Page) {
  await page.goto(URLS.LOGIN);

  const loginPage = new LoginPage(page);
  await loginPage.login(
    TEST_USERS.VALID_USER.username,
    TEST_USERS.VALID_USER.password
  );

  const changeEntity = new ChangeEntity(page);
  await changeEntity.selectEntity(TEST_USERS.VALID_USER.entityName);
  await changeEntity.selectAreYouSureConfirmButton();
}
function normalizeName(name: string): string {
  const withoutId = name.split('(')[0].trim();
  const [last, ...first] = withoutId.split(',').map((part) => part.trim());
  return (first.length ? [...first, last] : [last]).join(' ').replace(/\s+/g, ' ');
}
