// Settings > Plugins > Paseo Hub.
//
// This is the supported setup path. Environment variables still work, but
// users should not have to know how the daemon was launched.

import { useSettings, type PluginSurfaceProps } from "@getpaseo/plugin/client";
import React, { useEffect, useMemo, useState } from "react";
import { Pressable, ScrollView, TextInput, View } from "react-native";

import { hubSettings, type HubSettings } from "../shared/settings";
import { Text } from "./lib/i18n";

function Field({
  label,
  hint,
  children,
}: {
  label: string;
  hint?: string;
  children: React.ReactNode;
}) {
  return (
    <View style={{ gap: 4 }}>
      <Text style={{ fontSize: 12, fontWeight: "600" }}>{label}</Text>
      {hint ? <Text style={{ fontSize: 11, opacity: 0.65 }}>{hint}</Text> : null}
      {children}
    </View>
  );
}

export function HubSettingsScreen({ theme, layout }: PluginSurfaceProps) {
  const c = theme.colors;
  const settings = useSettings(hubSettings);
  const [draft, setDraft] = useState<HubSettings>({});
  const [nodesText, setNodesText] = useState("[]");
  const [localError, setLocalError] = useState<string | null>(null);
  const pad = layout.compact ? 16 : 24;

  useEffect(() => {
    if (settings.status !== "ready") return;
    setDraft(settings.values);
    setNodesText(JSON.stringify(settings.values.nodes ?? [], null, 2));
  }, [settings.status, settings.status === "ready" ? settings.revision : ""]);

  const inputStyle = useMemo(
    () => ({
      backgroundColor: c.surface1 ?? c.surface0,
      borderColor: c.border,
      borderWidth: 1,
      borderRadius: 8,
      paddingHorizontal: 10,
      paddingVertical: 8,
      color: c.foreground,
      fontSize: 13,
    }),
    [c],
  );

  if (settings.status === "loading") {
    return <Text style={{ padding: pad }}>Loading settings…</Text>;
  }
  if (settings.status === "error") {
    return <Text style={{ padding: pad }}>Could not load settings: {settings.error}</Text>;
  }
  if (settings.status === "invalid") {
    return (
      <Text style={{ padding: pad }}>
        Settings are invalid: {settings.error}. Reset them below to recover.
      </Text>
    );
  }

  const update = (patch: Partial<HubSettings>) => setDraft((current) => ({ ...current, ...patch }));

  const save = async () => {
    setLocalError(null);
    let nodes = draft.nodes;
    if (nodesText.trim()) {
      try {
        const parsed = JSON.parse(nodesText);
        if (!Array.isArray(parsed)) throw new Error("Nodes must be a JSON array.");
        nodes = parsed;
      } catch (error: any) {
        setLocalError(`Nodes JSON: ${String(error?.message ?? error)}`);
        return;
      }
    }
    const saved = await settings.save({ ...draft, nodes }, settings.revision);
    if (saved) setDraft({ ...draft, nodes });
  };

  const reset = async () => {
    setLocalError(null);
    const ok = await settings.reset();
    if (ok) {
      setDraft({});
      setNodesText("[]");
    }
  };

  return (
    <ScrollView style={{ flex: 1 }} contentContainerStyle={{ padding: pad, gap: 16 }}>
      <Text style={{ fontSize: 18, fontWeight: "700" }}>Paseo Hub</Text>
      <Text style={{ fontSize: 12, opacity: 0.7 }}>
        These settings are stored on the daemon host. Environment variables still work as a
        fallback for headless installs.
      </Text>

      <Field label="Language" hint="Applies to the Hub panels. English is the default.">
        <View style={{ flexDirection: "row", gap: 8 }}>
          {([
            ["en", "English"],
            ["zh", "中文"],
          ] as const).map(([value, label]) => {
            const active = (draft.language ?? "en") === value;
            return (
              <Pressable
                key={value}
                onPress={() => update({ language: value })}
                style={{
                  paddingVertical: 6,
                  paddingHorizontal: 12,
                  borderRadius: 8,
                  borderWidth: 1,
                  borderColor: active ? c.accent : c.border,
                  backgroundColor: active ? c.accent : "transparent",
                }}
              >
                <Text style={{ fontSize: 12, color: active ? c.accentForeground : c.foreground }}>
                  {label}
                </Text>
              </Pressable>
            );
          })}
        </View>
      </Field>

      <Field
        label="Demo mode"
        hint="Show sample data in every panel. Turn this on to try the plugin without a guard backend."
      >
        <Pressable
          onPress={() => update({ demoMode: !draft.demoMode })}
          style={{
            paddingVertical: 6,
            paddingHorizontal: 12,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: draft.demoMode ? c.statusSuccess : c.border,
            backgroundColor: draft.demoMode ? `${c.statusSuccess}22` : "transparent",
            alignSelf: "flex-start",
          }}
        >
          <Text style={{ fontSize: 12 }}>{draft.demoMode ? "On" : "Off"}</Text>
        </Pressable>
      </Field>

      <Field
        label="News API base URL"
        hint="Optional. Leave empty to hide the news panel. Example: https://your-news-api.example"
      >
        <TextInput
          value={draft.newsBaseUrl ?? ""}
          onChangeText={(value) => update({ newsBaseUrl: value })}
          placeholder="https://…"
          placeholderTextColor={c.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
      </Field>

      <Field label="News actor" hint="Optional user-agent suffix for the news API.">
        <TextInput
          value={draft.newsActor ?? ""}
          onChangeText={(value) => update({ newsActor: value })}
          placeholder="your-name"
          placeholderTextColor={c.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
      </Field>

      <Field
        label="Nodes file"
        hint="Optional JSON file with extra nodes. Defaults to ~/.config/paseo-hub/nodes.json."
      >
        <TextInput
          value={draft.nodesFile ?? ""}
          onChangeText={(value) => update({ nodesFile: value })}
          placeholder="~/.config/paseo-hub/nodes.json"
          placeholderTextColor={c.foregroundMuted}
          autoCapitalize="none"
          autoCorrect={false}
          style={inputStyle}
        />
      </Field>

      <Field
        label="Nodes"
        hint={
          "JSON array. Each item: { id, name, transport: \"local\"|\"ssh\", target, provider: " +
          "\"none\"|\"zzguard\", guard: { db, unit, control, config, ipset } }"
        }
      >
        <TextInput
          value={nodesText}
          onChangeText={setNodesText}
          multiline
          numberOfLines={10}
          autoCapitalize="none"
          autoCorrect={false}
          style={[inputStyle, { minHeight: 160, textAlignVertical: "top", fontFamily: "monospace" }]}
        />
      </Field>

      {localError ? <Text style={{ color: c.statusDanger, fontSize: 12 }}>{localError}</Text> : null}
      {settings.saveError ? (
        <Text style={{ color: c.statusDanger, fontSize: 12 }}>{settings.saveError}</Text>
      ) : null}

      <View style={{ flexDirection: "row", gap: 8 }}>
        <Pressable
          onPress={save}
          disabled={settings.saving}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 16,
            borderRadius: 8,
            backgroundColor: c.accent,
            opacity: settings.saving ? 0.6 : 1,
          }}
        >
          <Text style={{ color: c.accentForeground, fontSize: 13, fontWeight: "600" }}>
            {settings.saving ? "Saving…" : "Save"}
          </Text>
        </Pressable>
        <Pressable
          onPress={reset}
          disabled={settings.saving}
          style={{
            paddingVertical: 8,
            paddingHorizontal: 16,
            borderRadius: 8,
            borderWidth: 1,
            borderColor: c.border,
          }}
        >
          <Text style={{ fontSize: 13 }}>Reset</Text>
        </Pressable>
      </View>
    </ScrollView>
  );
}
