# Deployment Guide

## Automated Deployment with GitHub Actions

This project is configured for automated CI/CD deployment to Azure App Service when you push to the main branch.

### Prerequisites

1. **Azure Account** - [Create free account](https://azure.microsoft.com/free/)
2. **GitHub Repository** - Already created at: `https://github.com/ajayranjanpalai/Sales-Revenue-Analysis-Dashboard`

### Setup Steps

#### 1. Create Azure App Service

```bash
# Using Azure CLI
az webapp up --name <app-name> --resource-group <resource-group> --runtime "PYTHON|3.11" --sku B1
```

Or use [Azure Portal](https://portal.azure.com):
- Create App Service → Python 3.11 → Linux → B1 Plan

#### 2. Add GitHub Secrets

In your GitHub repository:
1. Go to **Settings → Secrets and variables → Actions**
2. Add these secrets:
   - `AZURE_APP_NAME`: Your Azure App Service name
   - `AZURE_PUBLISH_PROFILE`: Download from Azure Portal (App Service → Deployment center)

#### 3. Push to Deploy

```bash
git add .
git commit -m "Add GitHub Actions deployment"
git push origin main
```

GitHub Actions will:
✅ Install dependencies
✅ Run tests (if configured)
✅ Deploy to Azure automatically

### Local Development

```bash
# Install dependencies
python -m pip install -r requirements.txt

# Run locally
python app.py

# Access at http://127.0.0.1:8050
```

### Files Added

- `.github/workflows/deploy.yml` - CI/CD pipeline
- `Procfile` - Deployment startup command
- `web.config` - IIS configuration for Azure
- `requirements.txt` - Updated with production dependencies

### Environment Variables

The app respects these environment variables:
- `PORT` - Server port (default: 8050)
- `DASH_DEBUG` - Enable debug mode (default: false)

### Troubleshooting

**Deployment fails?**
- Check Azure App Service logs: `az webapp log tail --name <app-name>`
- Verify Python version matches requirements

**App crashes after deployment?**
- Check startup logs in Azure Portal
- Ensure all dependencies are in `requirements.txt`

### Support

For questions about GitHub Actions: https://docs.github.com/actions
For Azure deployment: https://learn.microsoft.com/azure/app-service
