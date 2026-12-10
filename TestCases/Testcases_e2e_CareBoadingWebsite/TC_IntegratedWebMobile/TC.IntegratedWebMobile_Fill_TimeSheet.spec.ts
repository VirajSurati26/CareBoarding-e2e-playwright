import { test, expect, Page } from '@playwright/test';
import { LoginPage } from '@/pageObjects/BaseClass/LoginPage';
import { ChangeEntity } from '@/pageObjects/BaseClass/ChangeEntity';
import { Employee } from '@/pageObjects/Employee/Past_Visit_Create_TimeSheet';
import { MobileApp } from '@/pageObjects/IntegratedWebMobileApp/IntegratedWebMobile_Fill_TimeSheet';
import { BasePage } from '@/pageObjects/BaseClass/BasePage';
import { MissedCard } from '@/pageObjects/Visit_Review_In_Visits_Module/Visit_Review_MissedCard';
import { TEST_USERS, URLS } from '@/data/testData/testData';
import { Visit_Review_IN_Visits_Field } from '@/pageObjects/Visits_Module/Visit_Review_In_Visits_Field';


test('Verify Web Visit in Mobile', async ({ page }) => {

  test.setTimeout(180000);

  // Login
  await loginAndSelectEntity(page);

  // Create Timesheet
  const employee = new Employee(page);
  await employee.SearchEmployeePatientorPayer();
  await employee.clickCalendarButton();
  await employee.selectCurrentDate();
  await employee.selectPayRateByIndex(1);
  await employee.selectPOC('TESTING');
  await employee.selectServiceCode('G0156');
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
  const patient = normalizeName('Unknown Patient');
  const time = formatTime('08:00');

  const mobileApp = new MobileApp();
  await mobileApp.startEmulator();
  await mobileApp.startAppium();
  await mobileApp.connectDevice(
    process.env.ANDROID_DEVICE_ID || 'Pixel 6a',
    process.env.ANDROID_APK_PATH!
  );

  await mobileApp.login(
    TEST_USERS.MOBILE_USER.username,
    TEST_USERS.MOBILE_USER.password
  );

  expect(await mobileApp.findRecentVisit(
    TEST_USERS.VALID_USER.username,
    patient,
    time
  )).toBe(true);

  await mobileApp.clickVisit(patient, time);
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
});

async function loginAndSelectEntity(page: Page) {
  await page.goto(URLS.LOGIN);

  const loginPage = new LoginPage(page);
  await loginPage.login(
    TEST_USERS.VALID_USER.username,
    TEST_USERS.VALID_USER.password
  );

  const changeEntity = new ChangeEntity(page);
  const validUser = TEST_USERS.VALID_USER as typeof TEST_USERS.VALID_USER & { entityName: string };
  await changeEntity.selectEntity(validUser.entityName);
}
function normalizeName(name: string): string {
  return name.trim().replace(/\s+/g, ' ');
}

function formatTime(time: string): string {
  return time.trim();
}
