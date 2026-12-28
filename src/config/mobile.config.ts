export const MOBILE_CONFIG = {
    emulator: {
        androidHome:
            process.env.ANDROID_HOME ||
            process.env.ANDROID_SDK_ROOT ||
            '',
        avdName:
            process.env.ANDROID_AVD_NAME ||
            'Pixel_2_API_30',
    },

    appium: {
        hostname: process.env.APPIUM_HOST || '127.0.0.1',
        port: Number(process.env.APPIUM_PORT || 4723),
        path: process.env.APPIUM_PATH || '/',
    },

    device: {
        deviceName:
            process.env.ANDROID_DEVICE_ID ||
            process.env.ANDROID_DEVICE_NAME ||
            'emulator-5554',

        appPackage:
            process.env.ANDROID_APP_PACKAGE ||
            process.env.APP_PACKAGE ||
            '',

        appActivity:
            process.env.ANDROID_APP_ACTIVITY ||
            process.env.APP_ACTIVITY ||
            '',

        appWaitActivity:
            process.env.ANDROID_APP_WAIT_ACTIVITY ||
            process.env.APP_WAIT_ACTIVITY ||
            '',

        appPath:
            process.env.ANDROID_APK_PATH ||
            process.env.APP_PATH ||
            '',
    },

    timeout: {
        short: 3000,
        medium: 10000,
        long: 20000,
        appiumStartup: 30000,
        emulatorStartup: 60000,
    },
} as const;