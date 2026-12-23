// Karma configuration for @honuware/ui.
// https://karma-runner.github.io/latest/config/configuration-file.html
// Adds a ChromeHeadlessNoSandbox launcher so the same command works locally
// and in CI containers (which run as root and need --no-sandbox).

module.exports = function (config) {
  config.set({
    basePath: '',
    frameworks: ['jasmine', '@angular-devkit/build-angular'],
    plugins: [
      require('karma-jasmine'),
      require('karma-chrome-launcher'),
      require('karma-jasmine-html-reporter'),
      require('karma-coverage'),
      require('@angular-devkit/build-angular/plugins/karma'),
    ],
    client: {
      jasmine: {},
      clearContext: false,
    },
    jasmineHtmlReporter: {
      suppressAll: true,
    },
    coverageReporter: {
      dir: require('path').join(__dirname, '../../coverage/honuware-ui'),
      subdir: '.',
      reporters: [{ type: 'html' }, { type: 'text-summary' }],
    },
    reporters: ['progress', 'kjhtml'],
    browsers: ['ChromeHeadlessNoSandbox'],
    customLaunchers: {
      ChromeHeadlessNoSandbox: {
        base: 'ChromeHeadless',
        flags: [
          '--no-sandbox',
          '--disable-gpu',
          // Two connections in one page find each other by this machine's own
          // address. Chrome hides that behind a name only a network can look up.
          '--disable-features=WebRtcHideLocalIpsWithMdns',
        ],
      },
    },
    restartOnFileChange: true,
  });
};
