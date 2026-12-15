import { getSystemSettings, getConfiguredAuthFlags, getControlStatuses, isConsentRequired } from "@xk2800/nextjs-template/settings/queries"
import SystemSettingsForm, { type SettingsSection } from "./system-settings-form"

/** Admin settings page body. `sections` limits which parts show (default: all). */
export default async function SystemSettingsSection({ sections }: { sections?: SettingsSection[] } = {}) {
  const settings = await getSystemSettings()
  const configuredFlags = getConfiguredAuthFlags()

  // Show the effective consent mode (null = NEXT_PUBLIC_COOKIE_BANNER default).
  return (
    <SystemSettingsForm
      initialSettings={{ ...settings, consentRequired: isConsentRequired(settings) }}
      configuredFlags={configuredFlags}
      controlStatus={getControlStatuses()}
      sections={sections}
    />
  )
}
