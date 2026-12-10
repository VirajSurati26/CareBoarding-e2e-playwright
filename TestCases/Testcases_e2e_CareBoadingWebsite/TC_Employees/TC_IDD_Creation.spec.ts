import { test, expect } from '@playwright/test';
import { LoginPage } from "@/pageObjects/BaseClass/LoginPage";
import { TEST_USERS, URLS } from "@/data/testData/testData";
import { ChangeEntity } from "@/pageObjects/BaseClass/ChangeEntity";
import { Employee } from "@/pageObjects/Employee/Reguler_Visit_Create_Employee";

const loginAndSelectEntity = async (page: any) => {
    const loginPage = new LoginPage(page);
    const changeEntity = new ChangeEntity(page);
    await loginPage.maximizeWindow();
    await loginPage.goto(URLS.LOGIN);
    await loginPage.login(TEST_USERS.ADMIN_USER.username, TEST_USERS.ADMIN_USER.password);
    await changeEntity.selectEntity('Pennsylvania (PA)');
    await changeEntity.selectAreYouSureConfirmButton();
};

test.describe('Select employees module', () => {
    test('Login, select entity, search and open employee', async ({ page }) => {
        test.setTimeout(180000);

        await loginAndSelectEntity(page);
        expect(page.url()).toContain(URLS.DASHBOARD);
        const employee = new Employee(page);
        await employee.SearchEmployeePatientorPayer();
        // await employee.clickEmployeeButtonsideMenu()    
        // await employee.clickSearchEmployeeButt
        // await employee.selectAndOpenEmployee(0);
        await employee.clickCalendarButton();
        await employee.selectCurrentDate();
        await page.waitForTimeout(5000);
        await employee.selectPatientByIndex(0);
        await page.waitForTimeout(100000);
        const { startTime, endTime } = await employee.generateNonOverlappingVisitTime();
        await employee.fillVisitTime(startTime, endTime);
        await (employee as any).click_Non_IDD_VisitOption();
        await (employee as any).createIDDVisitWithPOC();
        await employee.selectPayRateByIndex(1);
    })

});