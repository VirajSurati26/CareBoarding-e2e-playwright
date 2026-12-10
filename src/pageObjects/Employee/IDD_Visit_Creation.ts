import { Page } from "@playwright/test";
import { ALL_LOCATORS } from '@/utils/UsingAllLocators';

export class IDDVisitCreation{
    readonly page: Page;
    
    constructor(page: Page) {
        this.page = page;
    }

    // Method to create an non-IDD visit with POC
    async createNonIDDVisitWithPOC(patientName: string, payRate: string, serviceCode: string): Promise<void> {
        await this.click_Non_IDD_VisitOption();

    }

    async click_Non_IDD_VisitOption(): Promise<void> {
        const nonIDDVisitOption = this.page.getByText('Non-IDD Visit', { exact: true }).first();
        await nonIDDVisitOption.waitFor({ state: 'visible', timeout: 15000 });
        await nonIDDVisitOption.click();
    }



    // Create IDD visit without POC 

    //Click the IDD visit button in the employee profile
    async clickIDDVisitButton(): Promise<void> {
        const iddVisitButton = this.page
            .locator(ALL_LOCATORS.EMPLOYEE_PROFILE.IDD_VISIT_BUTTON)
            .filter({ hasText: /idd[\s_-]*visit/i })
            .filter({ hasNotText: /non[\s_-]*idd[\s_-]*visit/i })
            .first();

        await iddVisitButton.waitFor({ state: 'visible', timeout: 15000 });
        await iddVisitButton.click();
    }
    

}