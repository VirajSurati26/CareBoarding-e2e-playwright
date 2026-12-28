import { Page } from '@playwright/test';
import { BasePage } from '@/pageObjects/BaseClass/BasePage';
import { ALL_LOCATORS } from '@/utils/UsingAllLocators';

export class Employee extends BasePage {
    constructor(page: Page) {
        super(page);
    }

    async SearchEmployeePatientorPayer(searchText: string = 'TWI-000003') {
        const searchInput = this.page.locator(ALL_LOCATORS.EMPLOYEE.searchEmployeePatientorPayer);
        const suggestionBox = this.page.locator(ALL_LOCATORS.EMPLOYEE.suggestionBox);
        await searchInput.click();
        await this.page.keyboard.press('Space');
        await this.page.waitForTimeout(3000);
        await searchInput.fill(searchText);
        await suggestionBox.waitFor({ state: 'visible', timeout: 15000 });
        // Wait for AJAX results to load — find the first option that contains our search text
        const matchingOption = suggestionBox.locator(`a:has-text("${searchText}")`).first();
        await matchingOption.waitFor({ state: 'visible', timeout: 15000 });
        await matchingOption.click();
    }

    async clickEmployeeButtonsideMenu(): Promise<void> {
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.loadingOverlay).waitFor({ state: 'hidden', timeout: 15000 }).catch(() => { });
        const link = this.page.locator(ALL_LOCATORS.EMPLOYEE.navLinkEmployees).filter({ hasText: 'Employees' }).first();
        await link.waitFor({ state: 'visible', timeout: 10000 });
        await link.click();
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.searchEmployeeBtn).waitFor({ state: 'visible', timeout: 15000 });
    }

    async clickSearchEmployeeButton(): Promise<void> {
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.searchEmployeeBtn).click();

    }

    async selectAndOpenEmployee(index: number): Promise<string> {
        const row = this.page.locator(ALL_LOCATORS.EMPLOYEE.employeeTableRow).nth(index);
        const name = await row.locator('td').nth(1).textContent();
        await row.locator('td').nth(1).locator('a').click();
        await this.page.waitForLoadState('networkidle', { timeout: 10000 }).catch(() => { });
        return name ?? '';
    }

    async clickCalendarButton(): Promise<void> {
        await this.page.locator('.preloader').waitFor({ state: 'hidden', timeout: 10000 }).catch(() => { });
        const btn = this.page.locator('a[href*="/admin/employee-schedule/"]').filter({ hasText: 'View Calendar' }).first();
        await btn.waitFor({ state: 'visible', timeout: 10000 });
        await Promise.all([ this.page.waitForURL('**/admin/employee-schedule/**', { waitUntil: 'commit', timeout: 30000 }), btn.click()]);
    }

    async selectCurrentDate(): Promise<void> {
        const today = new Date();
        const date = `${today.getFullYear()}-${String(today.getMonth() + 1).padStart(2, '0')}-${String(today.getDate()).padStart(2, '0')}`;
        await this.page.locator('.loading-overlay.is-active, .preloader:visible').first().waitFor({ state: 'hidden', timeout: 30000 });
        const dayLocator = this.page.locator(`.fc-day-top[data-date="${date}"]`).first();
        await dayLocator.waitFor({ state: 'visible', timeout: 30000 });
        await this.page.locator('.loading-overlay.is-active, .preloader:visible').first().waitFor({ state: 'hidden', timeout: 30000 });
        await dayLocator.click();
    }

    async generatePastVisitTime(): Promise<{ startTime: string; endTime: string }> {
        const now = Date.now();

        // End time: between 1 min and 1 hour ago (always in the past)
        const safeMaxEnd = now - 1 * 60 * 1000;       // at least 1 min ago
        const safeMinEnd = now - 1 * 60 * 60 * 1000;  // at most 1 hour ago
        const endMs = safeMinEnd + Math.random() * (safeMaxEnd - safeMinEnd);

        // Visit duration: 30–60 mins
        const visitLengthMins = 30 + Math.floor(Math.random() * 31);
        const startMs = endMs - visitLengthMins * 60 * 1000;

        const format = (d: Date) =>
            `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

        const startTime = format(new Date(startMs));
        const endTime = format(new Date(endMs));

        await this.fillVisitTime(startTime, endTime);

        return { startTime, endTime };
    }

    async fillVisitTime(startTime: string, endTime: string): Promise<void> {
        const inTimeInput = this.page.locator(ALL_LOCATORS.EMPLOYEE.inTimeInput);
        const outTimeInput = this.page.locator(ALL_LOCATORS.EMPLOYEE.outTimeInput);

        await inTimeInput.waitFor({ state: 'visible', timeout: 5000 });
        await inTimeInput.fill(startTime);
        await outTimeInput.fill(endTime);
    }

    async selectPatientByIndex(index: number, dropdownSelector?: string): Promise<string> {
        const selector = dropdownSelector || ALL_LOCATORS.EMPLOYEE.patientDropdown;
        const dropdown = this.page.locator(selector).first();
        await dropdown.waitFor({ state: 'visible', timeout: 10000 });
        await dropdown.click();
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).first().waitFor({ state: 'visible', timeout: 8000 });
        const patientName = await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).nth(index).textContent();
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).nth(index).click();
        await this.page.waitForLoadState('networkidle', { timeout: 8000 }).catch(() => { });
        return patientName?.trim() || '';
    }

    async selectPayRateByIndex(index: number): Promise<string> {
        const payRateDropdown = this.page.locator(ALL_LOCATORS.EMPLOYEE.payRateDropdown).first();
        await payRateDropdown.waitFor({ state: 'visible', timeout: 10000 });
        await payRateDropdown.click();
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).first().waitFor({ state: 'visible', timeout: 8000 });
        const payRate = await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).nth(index).textContent() || '';
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).nth(index).click();
        return payRate.trim();
    }

    private async selectDropdownOption(dropdownLocator: any, textToSearch: string): Promise<string> {
        await dropdownLocator.waitFor({ state: 'visible', timeout: 10000 });
        await dropdownLocator.click();

        const searchField = this.page.locator('input.select2-search__field');
        await searchField.waitFor({ state: 'visible', timeout: 5000 });
        await searchField.focus();
        await searchField.pressSequentially(textToSearch, { delay: 50 });

        await this.page.waitForTimeout(1000);
        await this.page.locator('.select2-results__option:has-text("Searching")').waitFor({ state: 'hidden', timeout: 8000 }).catch(() => { });

        const firstWord = textToSearch.split(' ')[0];
        const option = this.page.locator(ALL_LOCATORS.EMPLOYEE.select2ResultsOption).filter({ hasText: firstWord }).first();
        await option.waitFor({ state: 'visible', timeout: 10000 });
        const selectedText = await option.textContent() || '';
        await searchField.press('Enter');
        return selectedText.trim();
    }

    async selectPOC(pocName: string): Promise<string> {
        return this.selectDropdownOption(this.page.locator(ALL_LOCATORS.EMPLOYEE.pocDropdown).first(), pocName);
    }

    async selectServiceCode(serviceCodeName: string): Promise<string> {
        return this.selectDropdownOption(this.page.locator(ALL_LOCATORS.EMPLOYEE.serviceCodeDropdown).first(), serviceCodeName);
    }

    async clickCreateButton(): Promise<void> {
        await this.page.locator(ALL_LOCATORS.EMPLOYEE.createButton).click();
    }

    async clickOKButtonandPrintValidationMessage(): Promise<void> {
        await this.page.getByRole('button', { name: 'OK' }).click();
    }

    async getRandomPastSlot(): Promise<{ start: string; end: string }> {
        const now = Date.now();

        // Visit duration: 30–60 mins
        const visitLengthMins = 30 + Math.floor(Math.random() * 31);
        const durationMs = visitLengthMins * 60 * 1000;

        // End time: between 5 min and 60 min ago
        const safeMaxEnd = now - 5 * 60 * 1000;
        const safeMinEnd = now - 60 * 60 * 1000;

        const endDate = new Date(
            safeMinEnd + Math.random() * (safeMaxEnd - safeMinEnd)
        );
        const startDate = new Date(endDate.getTime() - durationMs);

        const fmt = (d: Date) =>
            `${String(d.getHours()).padStart(2, '0')}:${String(d.getMinutes()).padStart(2, '0')}`;

        const start = fmt(startDate);
        const end = fmt(endDate);

        // Actually fill the time inputs on the page
        await this.fillVisitTime(start, end);

        return { start, end };
    }
}