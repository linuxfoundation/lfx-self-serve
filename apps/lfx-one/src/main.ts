// Copyright The Linux Foundation and each contributor to LFX.
// SPDX-License-Identifier: MIT

// Initialize console override BEFORE any other imports to catch all errors
import { initializeConsoleOverride } from './app/shared/utils/console-override';

initializeConsoleOverride();

import { captureRegisterLinkCode } from './app/shared/utils/register-link-code.util';

// Before anything reads the address bar (router, RUM, LaunchDarkly, Intercom): a register link's discount code is taken out of it (#7722).
captureRegisterLinkCode();

import { bootstrapApplication } from '@angular/platform-browser';
import '@linuxfoundation/lfx-ui-core';

import { AppComponent } from './app/app.component';
import { appConfig } from './app/app.config';

bootstrapApplication(AppComponent, appConfig).catch((err) => console.error(err));
