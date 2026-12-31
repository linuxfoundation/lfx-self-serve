---
title: Marketing OS model settings
description: Choose and test the chat model for a foundation with Marketing OS enabled.
audience: [all]
product_area: Dashboards
tags: [marketing os, chat, administrator, model settings, openrouter]
last_updated: 2026-12-30
intercom_collection: Dashboards
---

Only **Marketing OS administrators** see **Admin** when model settings are enabled for the selected project or foundation. The choice applies to Bot chats throughout that foundation. Brand Book generation has a separate model setting on the server.

## Choose a model

1. Select your project or foundation and open **Marketing OS → Admin → Model settings**.
2. Check the saved model or server default shown above the form.
3. Choose a **Provider**. For a local model, select a model available on this server.
4. For **OpenRouter**, check the suggested **Model ID**, enter an exact ID, or choose from the available models. If **API key** is required, enter the full key without spaces. When the field is optional, leave it blank to keep the saved key or use the configured server key.
5. Select **Test connection**. The check sends no prompts and does not save changes.
6. Select **Save**. The server checks your choice again before applying it. A replacement key is encrypted when saved. Check the saved model shown at the top of the page.

When you use OpenRouter, messages and content Bots read go to OpenRouter and the model provider. Replies count against the foundation’s model budget. A saved foundation key can also be used for Brand Book generation.

## Resolve a problem

If a connection check fails, check the model ID and API key. If the message mentions price or spending limits, choose a different model or contact the server administrator. If someone else changed the settings, select **Reload settings** and review the latest choice before saving.

To replace your saved choice with the server’s default, select **Use server default**, review the provider and model, then select **Use default**. Future model changes on that provider apply automatically. If a provider change pauses chats, review the new provider and save a choice to resume them.
