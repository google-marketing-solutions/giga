<!--
Copyright 2025 Google LLC

Licensed under the Apache License, Version 2.0 (the "License");
you may not use this file except in compliance with the License.
You may obtain a copy of the License at

      http://www.apache.org/licenses/LICENSE-2.0

Unless required by applicable law or agreed to in writing, software
distributed under the License is distributed on an "AS IS" BASIS,
WITHOUT WARRANTIES OR CONDITIONS OF ANY KIND, either express or implied.
See the License for the specific language governing permissions and
limitations under the License.
-->

<img align="left" width="150" src="assets/logo.png" alt="logo" />

# GIGA: Gemini Insights Generation Analysis

[![GitHub last commit](https://img.shields.io/github/last-commit/google-marketing-solutions/giga)](https://github.com/google-marketing-solutions/giga/commits)

**Disclaimer: This is not an official Google product.**

## Latest Updates

- **December 2026:** Upgraded to Google Ads API v25 and removed developer token requirements following the [September 9, 2026 developer token sunset](https://developers.google.com/google-ads/api/docs/api-policy/developer-token) ([announcement](https://developers.google.com/ads/blog/posts/2026/09/new-onboarding-experience-for-google-ads-api)). Existing Apps Script deployments can safely delete the now-unused `DEVELOPER_TOKEN` script property (and Cloud Run deployments can remove `GOOGLE_ADS_DEVELOPER_TOKEN`).
- **May 2026:** Support deployment on Google Cloud Run (see [Cloud Run Deployment Guide](gcp/README.md)).
- **April 2026:** Account ID selector for Google Ads Manager accounts and added multi-select growth metrics.
- **March 2026:**
  - Agentic Insights Follow-up to power dynamic, ongoing chat analysis functionality.
  - Geographic features including support for location and language criterion lookups using Gemini.
  - [Copy Cat](https://github.com/google-marketing-solutions/copycat) format for campaign output generation.
- **February 2026:** Introduced user-specific property management to allow individual overrides of the Ads Account ID and Developer Token.
- **January 2026:** Added an option to specify the output language for generated insights.
- **December 2025:** Added performance metrics for campaign creation and introduced Dark Mode.
- **November 2025:** Added a direct "Export to Sheet" functionality for generated insights and keyword trends. Allowed customization of growth metrics (YoY, MoM, Last Month vs Average).

## Overview

GIGA is an AI-powered keyword intelligence and campaign generation tool. It
discovers trending search terms, clusters keywords semantically using Gemini,
and generates actionable insights and campaign recommendations to help advertisers
optimize their marketing strategies.

<p align="center">
  <img src="assets/screencast_demo_data.gif" alt="Demo Screencast" width="600"/>
</p>

_Please note: Search volume and other metrics are randomized for demonstration purposes._

## Challenge Addressed

Clients want to stay ahead of current search/keyword trends and capitalize on them quickly. Up-to-date insights into search trends are crucial for optimizing ad campaigns and driving sales in key product categories.

## Outcome & Impact

GIGA provides a clustering of all keyword ideas related to the input topic keywords. The solution also provides an insights summary page and recommendations for campaigns to create in order to capture current trending topics.

This provides clients with actionable, strategic insights for making marketing decisions and helps them create campaigns based on these insights.

Explore the search volume history of your seed keywords:

<p align="center">
  <img src="assets/explore_search_volume.png" alt="Explore Search Volume" width="400"/>
</p>

Analyze generated clusters to identify trending topics:

<p align="center">
  <img src="assets/explore_clusters.png" alt="Explore Clusters" width="400"/>
</p>

Inspect trending keywords:

<p align="center">
  <img src="assets/trends.png" alt="Explore Clusters" width="400"/>
</p>

## Services Used

This project utilizes the following Google services:

- **[Vertex AI](https://cloud.google.com/vertex-ai/docs):** Used for generating intelligent insights and clustering keywords using Gemini models.
- **[Google Ads API (Keyword Planner)](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-keyword-ideas):** Used for fetching keyword ideas, search volumes, and historical metrics.

## Limitations

- **[Keyword Idea Service](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-keyword-ideas):** This service provides data based on full months. Consequently, data for the current month is not yet available; it becomes accessible only after the month has concluded. Additionally, there is a ≈10 days delay (e.g. on 10th March, data for complete February will be available).
- **[Keyword Volume](https://developers.google.com/google-ads/api/docs/keyword-planning/generate-keyword-ideas#historical_metrics):** Please note that keyword volume figures are rounded.

## Prerequisites

- **Google Ads Account & Google Cloud Project with Google Ads API Access:** Enable the [Google Ads API](https://console.cloud.google.com/apis/library/googleads.googleapis.com) in your Google Cloud project and ensure your project has **"Basic"** or **"Standard"** access level (**"Test"** and **"Explorer"** access are not sufficient because Explorer access restricts Keyword Planner services; see [access levels](https://developers.google.com/google-ads/api/docs/access-levels) for details). Google Ads developer tokens were [discontinued on September 9, 2026](https://developers.google.com/google-ads/api/docs/api-policy/developer-token) ([announcement](https://developers.google.com/ads/blog/posts/2026/09/new-onboarding-experience-for-google-ads-api)) and are no longer required.
- Google Cloud Project with [Vertex AI](https://cloud.google.com/vertex-ai) enabled
- Google Workspace (to run [Google Apps Script](https://developers.google.com/apps-script))

## Get Started

To get started with GIGA:

1. Make a copy of the Google Apps Script project
   <a href="https://script.google.com/home/projects/1ISsbf-oDTHMzr-G6zIl3FmPz-ZkneTVQjfXehpG1mJLaFDTjyCvJprgA" target="_blank" rel="noopener noreferrer">template</a>

   <a href="https://script.google.com/home/projects/1ISsbf-oDTHMzr-G6zIl3FmPz-ZkneTVQjfXehpG1mJLaFDTjyCvJprgA" target="_blank" rel="noopener noreferrer"><img src="assets/copy_button.png" alt="Copy Button" width="200"/></a>

1. Link Apps Script to a Google Cloud Project. To do this, navigate to "Project Settings" and add your project number (only numbers, and not to be confused with the Project ID; full guide [here](https://developers.google.com/apps-script/guides/cloud-platform-projects)).

   <img src="assets/gcp_setup.png" alt="GCP Setup" width="400"/>

1. Deploy the solution as a Web-App
   (see [this](https://developers.google.com/apps-script/guides/web#deploy_a_script_as_a_web_app) for details)

   <img src="assets/web_app_setup.png" alt="Setup" width="400"/>

   The user set in "Execute as" needs at least the Vertex AI User ([roles/aiplatform.user](https://docs.cloud.google.com/vertex-ai/docs/general/access-control#aiplatform.user)) IAM role as well as [read access](https://support.google.com/google-ads/answer/9978556) to the associated Google Ads Account.

1. Setup
   When you run the application the first time, it'll automatically show the settings screen where you need to specify your Google Ads Account ID.

   <img src="assets/setup.png" alt="Setup" width="400"/>

## Contribution (Deploying the solution locally)

Since this is an open-source solution, it is also possible to make contributions by building additional features. To deploy the solution locally, you can follow these steps:

1. Ideally, you should already have installed: `node.js`, `npm`, and `git`.
2. Install [clasp](https://github.com/google/clasp). `clasp` allows you to develop your Apps Script projects locally. You will need this because GIGA is developed in Apps Script.
3. Clone this GitHub repository.
4. Open the cloned repo in your code editor (e.g., VS Code).
5. In your IDE, open the terminal and install [ASIDE](https://github.com/google/aside) by running this command: `npx @google/aside init`. During the installation, it will ask you a couple of questions:

- Project title - provide the name you want.
- Create Angular UI - select No.
- After that, it will ask 6-7 times to replace or overwrite certain files. For each question, select No.
- Next, it will ask you for "Script ID (optional)" and "Script ID for production environment (optional)". For both questions, you don't have to provide anything; you can just press Enter, and it will create the files automatically for you.
- After it finishes the installation process, it should provide you with Google Sheets and Apps Script links. The Apps Script link is what you will need.

6. Next, in your IDE terminal, run `npm run deploy`. **NOTE:** If you get the error "FAIL test/example-module.test.ts", just delete the "test" folder from the project directory and run the `npm run deploy` command again.
7. After it finishes, go to the [Apps Script](https://script.google.com/) page and open the project with the title you gave during the installation process.
8. Once you open the project, in the upper right corner, click on the blue button "Deploy" -> "New deployment".
9. It will open a popup. Click on the gear icon next to "Select type". Select "Web App". Add a description if you want. Once you are ready, click the "Deploy" button.
10. It will ask you to authorize access and grant permissions. Once you provide them, you should see a screen that says "Deployment successfully updated." On this screen, you will find the _Web app URL_. Copy the URL, open it in your browser, and you should see your GIGA app!

### Process of making changes and deploying

If you make changes to the code and want to deploy and test them, follow these steps:

1. After making changes, open the terminal in your IDE and run `npm run deploy`.
2. When the process is finished, go to the [Apps Script](https://script.google.com/) page and open your project. Click on the "Deploy" button -> "New deployment", and then click the "Deploy" button again.
3. After you get the message that the deployment is successfully updated, copy the link shown in the popup and open it in your browser.

**Keep in mind**: After each deployment, Apps Script gives you a new URL, so to see the latest version of the GIGA app, you need to use the URL from the latest deployment. If you are not sure what the URL is, you can find it by clicking on the "Deploy" button -> "Manage deployments", where you will find a list of versions you have deployed over time.
To test your web app, you can also use Apps Script [test deployments](https://developers.google.com/apps-script/guides/web#test_a_web_app_deployment).

## Troubleshooting

If you encounter issues, please verify the following:

- **[Google Ads API Access Level](https://developers.google.com/google-ads/api/docs/access-levels):** Ensure your linked Google Cloud project has the Google Ads API enabled and **"Basic"** or **"Standard"** access level in Google Cloud Console. Both Test and Explorer access are insufficient for Keyword Planner services.
- **Connection Test:** To verify your access to Vertex AI and the Google Ads API, you can make a copy of this [Test Spreadsheet](https://docs.google.com/spreadsheets/d/1ZUR1XxyCA48YhULFYUBOb86CMcgavD6boO5kNtb-kXk/view) and run the included tests.
