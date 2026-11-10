import { defineConfig, globalIgnores } from "eslint/config";
import nextVitals from "eslint-config-next/core-web-vitals";
import nextTs from "eslint-config-next/typescript";

const eslintConfig = defineConfig([
  ...nextVitals,
  ...nextTs,
  // Six-layer architectural boundary enforcement (Types -> Config -> Repo -> Service -> Runtime -> UI)
  {
    name: "gymflow/layer-types",
    files: [
      "src/types/**/*.{ts,tsx}",
      "src/lib/botsailor/types.ts",
      "src/lib/whatsapp/types.ts",
      "src/lib/chatbot-schema.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "@/config/*",
            "@/repo/*",
            "@/service/*",
            "@/runtime/*",
            "@/app/*",
            "@/components/*",
            "@/hooks/*",
            "@/lib/prisma",
            "@/lib/gym-data",
            "@/generated/*",
            "@prisma/*",
            "react",
            "react/*",
            "next",
            "next/*",
          ],
        },
      ],
    },
  },
  {
    name: "gymflow/layer-config-and-repo",
    files: [
      "src/config/**/*.{ts,tsx}",
      "src/lib/whatsapp/config.ts",
      "src/repo/**/*.{ts,tsx}",
      "src/lib/prisma.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "@/service/*",
            "@/runtime/*",
            "@/app/*",
            "@/components/*",
            "@/hooks/*",
            "react",
            "react/*",
            "next",
            "next/*",
          ],
        },
      ],
    },
  },
  {
    name: "gymflow/layer-service",
    files: [
      "src/service/**/*.{ts,tsx}",
      "src/lib/botsailor/**/!(types).ts",
      "src/lib/conversation/**/!(types).ts",
      "src/lib/whatsapp/**/!(types|config).ts",
      "src/lib/auth/password.ts",
      "src/lib/auth/rate-limit.ts",
      "src/lib/auth/session.ts",
      "src/lib/lead-mutations.ts",
      "src/lib/plan-mutations.ts",
      "src/lib/chatbot-config.ts",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "@/runtime/*",
            "@/app/*",
            "@/components/*",
            "@/hooks/*",
            "react",
            "react/*",
            "next",
            "next/*",
          ],
        },
      ],
    },
  },
  {
    name: "gymflow/ui-client-clean-boundaries",
    files: [
      "src/components/**/*.{ts,tsx}",
      "src/hooks/**/*.{ts,tsx}",
      "src/app/clients/ClientsTable.tsx",
      "src/app/chatbot-setup/ChatbotSetupManager.tsx",
    ],
    rules: {
      "no-restricted-imports": [
        "error",
        {
          patterns: [
            "@/generated/*",
            "@prisma/*",
            "@/lib/prisma",
            "@/repo/*",
            "@/service/*",
            "@/lib/botsailor/*",
            "@/lib/conversation/*",
            "@/lib/whatsapp/*",
            "@/lib/gym-data",
            "@/lib/auth/*",
            "@/app/simulator/*",
          ],
        },
      ],
    },
  },
  // Override default ignores of eslint-config-next.
  globalIgnores([
    // Default ignores of eslint-config-next:
    ".next/**",
    "out/**",
    "build/**",
    "next-env.d.ts",
    "src/generated/**",
  ]),
]);

export default eslintConfig;
