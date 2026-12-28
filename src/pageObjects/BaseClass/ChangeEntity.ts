import { Page } from '@playwright/test';
import { ALL_LOCATORS } from '@/utils/UsingAllLocators';

export class ChangeEntity {

    constructor(private page: Page) { }

    // Select an entity
    async selectEntity(entityName: string): Promise<void> {

        // Open dropdown
        await this.page.locator( ALL_LOCATORS.CHANGE_ENTITY.entityDropdown).click();

        // Search entity if search field is available
        const searchInput = this.page.locator(ALL_LOCATORS.CHANGE_ENTITY.searchField);

        if (await searchInput.isVisible().catch(() => false)) {
            await searchInput.fill(entityName);
        }

        // Find matching entity option
        const option = this.page.getByRole('option', { name: entityName, exact: true })
        .or(this.page.locator(ALL_LOCATORS.CHANGE_ENTITY.entityOptions).filter({ hasText: entityName }))
            .first();

        // Click matching entity
        await option.click();

    }

    // Get currently selected entity
    async getCurrentEntity(): Promise<string> {

        const text = await this.page.locator(ALL_LOCATORS.CHANGE_ENTITY.entityDropdown).textContent()
        return text?.trim() || '';
    }

    // Get all available entities
    async getAvailableEntities(): Promise<string[]> {

        // Open dropdown
        await this.page.locator(ALL_LOCATORS.CHANGE_ENTITY.entityDropdown).click();

        // Wait for entity options
        const options = this.page.locator( ALL_LOCATORS.CHANGE_ENTITY.entityOptions);
        await options.first().waitFor({ state: 'visible' });

        // Get all entity names
        const entities = await options.allTextContents();

        // Close dropdown
        await this.page.keyboard.press('Escape');

        // Remove extra spaces and empty values
        return entities.map(entity => entity.trim()).filter(Boolean);

    }


    // Select "Are you sure?" pop up Confirm button
    async selectAreYouSureConfirmButton(): Promise<void> {
        const confirmButton = this.page.getByRole('button', { name: 'Yes, Change Entity' })
            .or(this.page.locator('button.swal2-confirm'))
            .first();
        await confirmButton.waitFor({ state: 'visible' });
        await confirmButton.click();
        await this.page.waitForLoadState('domcontentloaded');
        await this.page.locator('.loading-overlay.is-active, .preloader').first()
          
    }

    async selectYesButtonInConfirmationModal(): Promise<void> {
        const yesButton = this.page.locator('button.swal2-confirm.btn.btn-orange').first();
        await yesButton.waitFor({ state: 'visible', timeout: 15000 }).catch(() => { });
        await yesButton.click();
    }

}   
