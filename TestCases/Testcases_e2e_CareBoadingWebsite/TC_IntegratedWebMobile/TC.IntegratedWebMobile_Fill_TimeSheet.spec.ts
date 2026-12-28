import { test, expect, Page } from '@playwright/test';
import { LoginPage } from '@/pageObjects/BaseClass/LoginPage';
import { ChangeEntity } from '@/pageObjects/BaseClass/ChangeEntity';
import { Employee } from '@/pageObjects/Employee/Past_Visit_Create_TimeSheet';
import { IDDVisitCreation } from '@/pageObjects/Employee/IDD_Visit_Creation';
import { MobileApp } from '@/pageObjects/IntegratedWebMobileApp/IntegratedWebMobile_Fill_TimeSheet';
import { BasePage } from '@/pageObjects/BaseClass/BasePage';
import { MissedCard } from '@/pageObjects/Visit_Review_In_Visits_Module/Visit_Review_MissedCard';
import { TEST_USERS, URLS } from '@/data/testData/testData';
import { Visit_Review_IN_Visits_Field } from '@/pageObjects/Visits_Module/Visit_Review_In_Visits_Field';


test('Verify Web Visit in Mobile', async ({ page }) => {
  test.setTimeout(600000);
  const appPath = process.env.ANDROID_APK_PATH || process.env.APP_PATH;
  if (!appPath) {
    throw new Error('Set ANDROID_APK_PATH or APP_PATH before running the mobile test.');
  }

  // Login
  await loginAndSelectEntity(page);

  // Create Timesheet
  const employee = new Employee(page);
  await employee.SearchEmployeePatientorPayer();
  await employee.clickCalendarButton();
  await employee.selectCurrentDate();
  const patient = await employee.selectPatientByIndex(0);
  expect(patient).toBeTruthy();
  const { startTime } = await employee.generatePastVisitTime();
  await new IDDVisitCreation(page).click_Non_IDD_VisitOption();
  await employee.selectPayRateByIndex(1);
  await employee.selectPOC('TESTING (671268)');
  await employee.selectServiceCode('G0156 U7');
  await employee.clickCreateButton();
  await employee.clickOKButtonandPrintValidationMessage();

  // Create Missed Visit
  const visit = new Visit_Review_IN_Visits_Field(page);
  await visit.ClickINVisitInSideMenu();
  await visit.ClickVisitReviewOption();
  await visit.ClickTodayOptionInCalendar();

  const missed = new MissedCard(page);
  await missed.ClickMissedVisitcard();
  await missed.CreateNewRecentScheduledVisitForFirstMissedVisit();

  // Mobile Verification
  const mobilePatientName = normalizeName(patient);
  const time = formatTime(startTime);

  const mobileApp = new MobileApp();
  try {
    const deviceId = await mobileApp.startEmulator();
    await mobileApp.startAppium();
    await mobileApp.connectDevice(deviceId, appPath);
    await mobileApp.handleInitialScreen();
    await mobileApp.login(
      TEST_USERS.MOBILE_USER.username,
      TEST_USERS.MOBILE_USER.password
    );

    expect(await mobileApp.findRecentVisit(
      TEST_USERS.VALID_USER.username,
      mobilePatientName,
      time
    )).toBe(true);

    await mobileApp.clickVisit(mobilePatientName, time);
    await mobileApp.clickClockIn();
    await mobileApp.confirmCurrentLocation();
    await mobileApp.clickClockedInOk();
    await mobileApp.clickClockOut();
    await mobileApp.confirmCurrentLocation();
    await mobileApp.fillProgressNote('Completed visit tasks and patient care activities.');
    await mobileApp.clientVerification();
    await mobileApp.patientsSignature();
    await mobileApp.saveButton();
    await mobileApp.okButton();
  } finally {
    await mobileApp.closeDevice();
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
function formatTime(time: string): string {
  const [hourText, minute] = time.split(':');
  const hour = Number(hourText);
  return `${hour % 12 || 12}:${minute} ${hour >= 12 ? 'PM' : 'AM'}`;
}

function normalizeName(name: string): string {
  const withoutId = name.split('(')[0].trim();
  const [last, ...first] = withoutId.split(',').map((part) => part.trim());
  return (first.length ? [...first, last] : [last]).join(' ').replace(/\s+/g, ' ');
}
