import { Page } from "@playwright/test";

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
        const nonIDDVisitOption = this.page
            .locator('.visit-type-content')
            .filter({ hasText: 'Non-IDD Visit', visible: true })
            .first();
        await nonIDDVisitOption.click({ timeout: 15000 });
    }



    // Create IDD visit without POC 

    //Click the IDD visit button in the employee profile
    async clickIDDVisitButton(): Promise<void> {
        const iddVisitButton = this.page.getByText('IDD Visit', { exact: true });
        await iddVisitButton.waitFor({ state: 'visible', timeout: 15000 });
        await iddVisitButton.click();
    }
    

}