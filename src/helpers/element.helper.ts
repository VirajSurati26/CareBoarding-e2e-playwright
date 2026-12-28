import type { Browser } from 'webdriverio';

export class ElementHelper {
    constructor(
        private readonly driver: Browser,
        private readonly timeout = 15000
    ) {}

    async find(selector: string) {
        const element = await this.driver.$(selector);

        await element.waitForDisplayed({
            timeout: this.timeout,
        });

        return element;
    }

    async click(selector: string): Promise<void> {
        const element = await this.find(selector);
        await element.click();
    }

    async type(
        selector: string,
        value: string
    ): Promise<void> {
        const element = await this.find(selector);

        await element.clearValue();
        await element.setValue(value);
    }

    async visible(selector: string): Promise<boolean> {
        const element = await this.driver.$(selector);

        return element.isDisplayed().catch(() => false);
    }

    async text(selector: string): Promise<string> {
        const element = await this.find(selector);
        return element.getText();
    }

    async waitFor(
        selector: string,
        timeout = this.timeout
    ): Promise<void> {
        const element = await this.driver.$(selector);

        await element.waitForDisplayed({ timeout });
    }

    async scrollAndFind(selector: string) {
        const element = await this.driver.$(selector);

        await element.waitForExist({
            timeout: this.timeout,
        });

        await element.scrollIntoView();

        await element.waitForDisplayed({
            timeout: this.timeout,
        });

        return element;
    }
}