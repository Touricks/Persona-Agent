// Client-rendered public Landing/Auth page: real register/login backed by the Product API, workspace-scoped memory copy.

"use client";

import { Box, Button, Divider, Stack, TextField, Typography } from "@mui/material";
import type { ChangeEvent, CSSProperties, FormEvent, ReactNode } from "react";
import { useState } from "react";
import { authPasswordMinLength } from "@persona-memory/contracts";
import { registerAccount, loginAccount } from "../auth/auth-client";

type AuthFacadeMode = "signup" | "signin";
type AuthNotice = { severity: "error" | "info"; text: string } | undefined;

interface LandingStar {
  delay: string;
  dur: string;
  left: string;
  opHi: string;
  size: string;
  top: string;
}

interface LandingFeature {
  body: string;
  chip: string;
  chipBg: string;
  chipColor: string;
  iconBg: string;
  iconColor: string;
  iconKey: "import" | "bind" | "build" | "preview" | "chat";
  title: string;
}

const landingStars = buildLandingStars(70);

const trustChips = [
  "Workspace-scoped memory",
  "Versioned Persona profiles",
  "Read-only trace history",
  "No raw chat shown by default after retention cleanup"
] as const;

const landingFeatures: readonly LandingFeature[] = [
  {
    body: "Bring in Feishu text or canonical JSONL conversations.",
    chip: "Memory source",
    chipBg: "rgba(34,211,238,0.12)",
    chipColor: "#67e8f9",
    iconBg: "rgba(34,211,238,0.14)",
    iconColor: "#67e8f9",
    iconKey: "import",
    title: "Import conversations"
  },
  {
    body: "Resolve source speakers into target and context roles.",
    chip: "Action required",
    chipBg: "rgba(251,191,36,0.12)",
    chipColor: "#fcd34d",
    iconBg: "rgba(196,181,253,0.14)",
    iconColor: "#d8b4fe",
    iconKey: "bind",
    title: "Bind speakers"
  },
  {
    body: "Generate five-domain Persona profiles for target people.",
    chip: "Memory build",
    chipBg: "rgba(167,139,250,0.12)",
    chipColor: "#c4b5fd",
    iconBg: "rgba(167,139,250,0.14)",
    iconColor: "#c4b5fd",
    iconKey: "build",
    title: "Build persona memory"
  },
  {
    body: "Inspect Role, Dialogue, Decision, Relationship, and Topic memory.",
    chip: "Review",
    chipBg: "rgba(148,163,184,0.14)",
    chipColor: "#cbd5e1",
    iconBg: "rgba(244,114,182,0.14)",
    iconColor: "#f9a8d4",
    iconKey: "preview",
    title: "Preview the profile"
  },
  {
    body: "Talk to a profile-grounded contact powered by stored memory.",
    chip: "Uses memory",
    chipBg: "rgba(74,222,128,0.12)",
    chipColor: "#86efac",
    iconBg: "rgba(74,222,128,0.14)",
    iconColor: "#86efac",
    iconKey: "chat",
    title: "Chat with a Persona Agent"
  }
];

// Renders the Landing/Auth page, submitting register/login to the Product API and redirecting on success.
export function LandingAuthFacadePage(): ReactNode {
  const [mode, setMode] = useState<AuthFacadeMode>("signup");
  const [email, setEmail] = useState("");
  const [password, setPassword] = useState("");
  const [confirmPassword, setConfirmPassword] = useState("");
  const [notice, setNotice] = useState<AuthNotice>(undefined);
  const [submitting, setSubmitting] = useState(false);

  // Updates the transient email form value only.
  function handleEmailChange(event: ChangeEvent<HTMLInputElement>): void {
    setEmail(event.target.value);
    setNotice(undefined);
  }

  // Updates the transient password form value only.
  function handlePasswordChange(event: ChangeEvent<HTMLInputElement>): void {
    setPassword(event.target.value);
    setNotice(undefined);
  }

  // Updates the transient confirm-password form value only.
  function handleConfirmPasswordChange(event: ChangeEvent<HTMLInputElement>): void {
    setConfirmPassword(event.target.value);
    setNotice(undefined);
  }

  // Submits register or login to the Product API and redirects to Workbench on success.
  async function handleSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!email.includes("@")) {
      setNotice({ severity: "error", text: "Enter a valid email address to continue." });
      return;
    }
    if (password.length < authPasswordMinLength) {
      setNotice({ severity: "error", text: `Password must be at least ${authPasswordMinLength} characters.` });
      return;
    }
    if (mode === "signup" && password !== confirmPassword) {
      setNotice({ severity: "error", text: "Passwords do not match." });
      return;
    }

    setSubmitting(true);
    const result = mode === "signup" ? await registerAccount(email, password) : await loginAccount(email, password);
    setSubmitting(false);

    if (result.status === "error") {
      setNotice({ severity: "error", text: result.message });
      return;
    }

    window.location.assign("/workbench");
  }

  // Switches between sign-up and sign-in copy, clearing transient form and notice state.
  function handleModeChange(nextMode: AuthFacadeMode): void {
    setMode(nextMode);
    setPassword("");
    setConfirmPassword("");
    setNotice(undefined);
  }

  return (
    <Box
      data-screen-label="Landing Auth Facade"
      sx={{
        background: "linear-gradient(135deg, #05070F 0%, #090B18 55%, #0E1024 100%)",
        color: "#F5F7FB",
        fontFamily: "Manrope, ui-sans-serif, system-ui, sans-serif",
        minHeight: "100vh",
        overflowX: "hidden",
        position: "relative"
      }}
    >
      <LandingBackdrop />

      <Box sx={{ boxSizing: "border-box", p: { xs: "20px", md: "24px 64px" }, position: "relative", width: "100%", zIndex: 5 }}>
        <Box sx={{ alignItems: "center", display: "flex", flexWrap: "wrap", gap: "14px", justifyContent: "space-between" }}>
          <LandingBrandMark />
          <Stack direction="row" spacing="10px" useFlexGap>
            <Button
              onClick={() => {
                handleModeChange("signin");
              }}
              sx={navButtonSx}
              variant="outlined"
            >
              Sign In
            </Button>
            <Button
              onClick={() => {
                handleModeChange("signup");
              }}
              sx={navPrimaryButtonSx}
              variant="contained"
            >
              Sign Up
            </Button>
          </Stack>
        </Box>
      </Box>

      <Box
        sx={{
          boxSizing: "border-box",
          display: { xs: "block", md: "grid" },
          gap: { md: "56px" },
          gridTemplateColumns: { md: "1.05fr 0.95fr" },
          margin: "0 auto",
          maxWidth: "1360px",
          p: { xs: "20px 20px 60px", md: "24px 64px 70px" },
          position: "relative",
          zIndex: 5
        }}
      >
        <Box sx={{ alignItems: "center", display: { md: "contents" } }}>
          <Box sx={{ position: "relative" }}>
            <LandingOrbit />
            <Box sx={{ position: "relative", zIndex: 1 }}>
              <Typography
                component="h1"
                sx={{
                  fontFamily: '"Space Grotesk", sans-serif',
                  fontSize: { xs: "27px", md: "44px" },
                  fontWeight: 700,
                  letterSpacing: 0,
                  lineHeight: { xs: 1.2, md: 1.12 },
                  mb: { xs: "12px", md: "18px" },
                  mt: { xs: "22px", md: 0 },
                  maxWidth: "560px"
                }}
              >
                Turn conversations into living Persona Agents
              </Typography>
              <Typography sx={{ color: "#c7cede", fontSize: { xs: "14px", md: "16px" }, lineHeight: 1.6, mb: "14px", maxWidth: "520px" }}>
                Upload chats, bind speakers, build five-domain memory, and chat with the people your conversations remember.
              </Typography>
              <Typography sx={{ color: "#8a93a8", fontSize: { xs: "13px", md: "13.5px" }, lineHeight: 1.65, mb: { xs: "22px", md: "26px" }, maxWidth: "520px" }}>
                PersonaHub helps you transform real conversation history into structured, versioned persona memory. Each target role can become a profile-grounded chat
                contact you can inspect, update, and audit.
              </Typography>
              <Stack direction={{ xs: "column", sm: "row" }} spacing="12px" sx={{ mb: "12px" }} useFlexGap>
                <Button
                  onClick={() => {
                    handleModeChange("signup");
                  }}
                  sx={heroPrimaryButtonSx}
                  variant="contained"
                >
                  Sign Up
                </Button>
                <Button
                  onClick={() => {
                    handleModeChange("signin");
                  }}
                  sx={heroButtonSx}
                  variant="outlined"
                >
                  Sign In
                </Button>
              </Stack>
              <Typography sx={{ color: "#5a6478", fontSize: { xs: "11.5px", md: "12px" }, lineHeight: { xs: 1.6, md: 1.7 }, mb: { xs: "24px", md: "28px" } }}>
                No workspace yet? Create one after signing up.
                <Box component="br" sx={{ display: { xs: "none", md: "block" } }} />
                Your conversations stay workspace-scoped.
              </Typography>
              <Stack direction="row" spacing="8px" sx={{ flexWrap: "wrap", mb: { xs: "32px", md: 0 } }} useFlexGap>
                {trustChips.map((chip) => (
                  <Box component="span" key={chip} sx={trustChipSx}>
                    {chip}
                  </Box>
                ))}
              </Stack>
            </Box>
          </Box>

          <Box sx={{ mt: { xs: "0", md: 0 } }}>
            <AuthFacadeCard
              confirmPassword={confirmPassword}
              email={email}
              mode={mode}
              notice={notice}
              onConfirmPasswordChange={handleConfirmPasswordChange}
              onEmailChange={handleEmailChange}
              onModeChange={handleModeChange}
              onPasswordChange={handlePasswordChange}
              onSubmit={handleSubmit}
              password={password}
              submitting={submitting}
            />
          </Box>
        </Box>

        <Box sx={{ gridColumn: "1 / -1", mt: { xs: "36px", md: "31px" } }}>
          <Typography
            sx={{
              color: "#5a6478",
              fontSize: "11.5px",
              fontWeight: 700,
              letterSpacing: "0.6px",
              mb: "16px",
              textAlign: "center",
              textTransform: "uppercase"
            }}
          >
            What PersonaHub does
          </Typography>
          <Box sx={{ display: "grid", gap: { xs: "10px", md: "14px" }, gridTemplateColumns: { xs: "1fr", sm: "repeat(2, 1fr)", lg: "repeat(5, 1fr)" } }}>
            {landingFeatures.map((feature) => (
              <FeatureCard feature={feature} key={feature.title} />
            ))}
          </Box>
        </Box>
      </Box>
    </Box>
  );
}

// Builds the deterministic star field used by the Claude Design source.
function buildLandingStars(count: number): LandingStar[] {
  const stars: LandingStar[] = [];
  for (let i = 0; i < count; i += 1) {
    const a = Math.sin(i * 12.9898) * 43758.5453;
    const b = Math.sin(i * 78.233) * 12321.233;
    const r1 = a - Math.floor(a);
    const r2 = b - Math.floor(b);
    const r3 = (Math.sin(i * 3.777) * 999) % 1;
    const r3n = r3 < 0 ? r3 + 1 : r3;
    stars.push({
      delay: (r1 * 4).toFixed(2),
      dur: (2.5 + r3n * 3).toFixed(1),
      left: (r1 * 100).toFixed(2),
      opHi: (0.4 + r2 * 0.3).toFixed(2),
      size: (1 + r3n * 2).toFixed(1),
      top: (r2 * 100).toFixed(2)
    });
  }
  return stars;
}

// Renders the design-source gradient glow and deterministic star field.
function LandingBackdrop(): ReactNode {
  return (
    <Box sx={{ inset: 0, overflow: "hidden", pointerEvents: "none", position: "fixed", zIndex: 0 }}>
      {landingStars.map((star, index) => (
        <Box
          className="pm-star"
          component="span"
          key={`${star.left}-${star.top}-${index}`}
          style={{ animationDelay: `${star.delay}s`, animationDuration: `${star.dur}s`, opacity: star.opHi } as CSSProperties}
          sx={{ height: `${star.size}px`, left: `${star.left}%`, top: `${star.top}%`, width: `${star.size}px` }}
        />
      ))}
      <Box
        sx={{
          background: "radial-gradient(circle at 70% 70%, rgba(34,211,238,0.14) 0%, rgba(45,212,191,0.07) 35%, rgba(5,7,15,0) 70%)",
          bottom: "-18%",
          filter: "blur(10px)",
          height: "70%",
          position: "absolute",
          right: "-12%",
          width: "70%"
        }}
      />
      <Box
        sx={{
          background: "radial-gradient(circle, rgba(168,85,247,0.08) 0%, rgba(5,7,15,0) 70%)",
          height: "45%",
          left: "-10%",
          position: "absolute",
          top: "-10%",
          width: "45%"
        }}
      />
    </Box>
  );
}

// Renders the landing brand lockup from the design source.
function LandingBrandMark(): ReactNode {
  return (
    <Box sx={{ alignItems: "center", display: "flex", gap: "10px" }}>
      <Box
        aria-hidden="true"
        sx={{
          alignItems: "center",
          background: "linear-gradient(135deg,#14b8a6,#22d3ee)",
          borderRadius: "9px",
          boxShadow: "0 0 16px rgba(34,211,238,0.45)",
          display: "flex",
          flexShrink: 0,
          height: "32px",
          justifyContent: "center",
          width: "32px"
        }}
      >
        <BrandGlyph />
      </Box>
      <Typography
        sx={{
          fontFamily: '"Space Grotesk", sans-serif',
          fontSize: "16.5px",
          fontWeight: 700,
          letterSpacing: "0.2px",
          whiteSpace: "nowrap"
        }}
      >
        PersonaHub
      </Typography>
    </Box>
  );
}

interface AuthFacadeCardProps {
  confirmPassword: string;
  email: string;
  mode: AuthFacadeMode;
  notice: AuthNotice;
  onConfirmPasswordChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onEmailChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onModeChange: (mode: AuthFacadeMode) => void;
  onPasswordChange: (event: ChangeEvent<HTMLInputElement>) => void;
  onSubmit: (event: FormEvent<HTMLFormElement>) => void;
  password: string;
  submitting: boolean;
}

// Renders the real register/login form submitted to the Product API.
function AuthFacadeCard({
  confirmPassword,
  email,
  mode,
  notice,
  onConfirmPasswordChange,
  onEmailChange,
  onModeChange,
  onPasswordChange,
  onSubmit,
  password,
  submitting
}: AuthFacadeCardProps): ReactNode {
  const isSignup = mode === "signup";
  const authTitle = isSignup ? "Sign up" : "Sign in";
  const authSubtitle = isSignup ? "Create your PersonaHub account." : "Welcome back.";
  const switchLinkText = isSignup ? "Already have an account? Sign in" : "Need a workspace account? Sign up";
  const submitLabel = isSignup ? "Create account" : "Sign in";

  return (
    <Box
      sx={{
        backdropFilter: "blur(18px)",
        background: "rgba(12,16,32,0.72)",
        border: "1px solid rgba(34,211,238,0.22)",
        borderRadius: "20px",
        boxSizing: "content-box",
        boxShadow: "0 24px 60px rgba(0,0,0,0.4)",
        ml: { md: "auto" },
        mt: { xs: "32px", md: "29px" },
        maxWidth: "400px",
        p: "30px",
        width: "100%"
      }}
    >
      <Box component="form" onSubmit={onSubmit}>
        <Typography sx={{ fontFamily: '"Space Grotesk", sans-serif', fontSize: "19px", fontWeight: 700, mb: "4px" }}>{authTitle}</Typography>
        <Typography sx={{ color: "#8a93a8", fontSize: "12.5px", mb: "18px" }}>{authSubtitle}</Typography>

        {notice === undefined ? null : (
          <Box sx={notice.severity === "error" ? errorNoticeSx : infoNoticeSx}>
            <Typography sx={{ fontSize: "12px", lineHeight: 1.6 }}>{notice.text}</Typography>
          </Box>
        )}

        <Typography component="label" htmlFor="landing-auth-email" sx={{ color: "#8a93a8", display: "block", fontSize: "11px", fontWeight: 700, mb: "6px" }}>
          Email
        </Typography>
        <TextField
          autoComplete="email"
          fullWidth
          hiddenLabel
          id="landing-auth-email"
          onChange={onEmailChange}
          placeholder="you@email.com"
          size="small"
          sx={emailFieldSx}
          type="email"
          value={email}
          variant="outlined"
        />

        <Typography component="label" htmlFor="landing-auth-password" sx={{ color: "#8a93a8", display: "block", fontSize: "11px", fontWeight: 700, mb: "6px" }}>
          Password
        </Typography>
        <TextField
          autoComplete={isSignup ? "new-password" : "current-password"}
          fullWidth
          hiddenLabel
          id="landing-auth-password"
          onChange={onPasswordChange}
          placeholder="At least 8 characters"
          size="small"
          sx={emailFieldSx}
          type="password"
          value={password}
          variant="outlined"
        />

        {isSignup ? (
          <>
            <Typography
              component="label"
              htmlFor="landing-auth-confirm-password"
              sx={{ color: "#8a93a8", display: "block", fontSize: "11px", fontWeight: 700, mb: "6px" }}
            >
              Confirm password
            </Typography>
            <TextField
              autoComplete="new-password"
              fullWidth
              hiddenLabel
              id="landing-auth-confirm-password"
              onChange={onConfirmPasswordChange}
              placeholder="Re-enter your password"
              size="small"
              sx={emailFieldSx}
              type="password"
              value={confirmPassword}
              variant="outlined"
            />
          </>
        ) : null}

        <Button disabled={submitting} fullWidth sx={{ ...emailButtonSx, mt: "4px" }} type="submit" variant="contained">
          {submitLabel}
        </Button>

        <Divider aria-hidden="true" component="div" role="presentation" sx={dividerSx}>
          or
        </Divider>

        <Button disabled fullWidth startIcon={<GoogleGlyph />} sx={googleButtonSx} type="button" variant="outlined">
          Continue with Google (coming soon)
        </Button>

        <Box sx={{ fontSize: "12.5px", textAlign: "center" }}>
          <Button
            onClick={() => {
              onModeChange(isSignup ? "signin" : "signup");
            }}
            sx={switchButtonSx}
            type="button"
            variant="text"
          >
            {switchLinkText}
          </Button>
        </Box>
      </Box>
    </Box>
  );
}

// Renders one visual feature summary card from static marketing copy.
function FeatureCard({ feature }: { feature: LandingFeature }): ReactNode {
  return (
    <Box
      sx={{
        background: "rgba(12,16,32,0.6)",
        border: "1px solid rgba(255,255,255,0.09)",
        borderRadius: "14px",
        minHeight: { md: "169px" },
        p: "16px"
      }}
    >
      <Box
        aria-hidden="true"
        sx={{
          alignItems: "center",
          background: feature.iconBg,
          borderRadius: "8px",
          color: feature.iconColor,
          display: "flex",
          height: "30px",
          justifyContent: "center",
          mb: "12px",
          width: "30px"
        }}
      >
        <FeatureGlyph iconKey={feature.iconKey} />
      </Box>
      <Typography sx={{ fontSize: "13.5px", fontWeight: 700, lineHeight: 1.3, mb: "6px" }}>{feature.title}</Typography>
      <Typography sx={{ color: "#AAB2C3", fontSize: "12px", lineHeight: 1.55, mb: "10px" }}>{feature.body}</Typography>
      <Box
        component="span"
        sx={{
          background: feature.chipBg,
          borderRadius: "999px",
          color: feature.chipColor,
          fontSize: "10px",
          fontWeight: 700,
          px: "9px",
          py: "3px",
          whiteSpace: "nowrap"
        }}
      >
        {feature.chip}
      </Box>
    </Box>
  );
}

// Renders the decorative orbital identity graphic from the design source.
function LandingOrbit(): ReactNode {
  return (
    <Box aria-hidden="true" sx={{ display: { xs: "none", md: "block" }, height: "420px", opacity: 0.22, pointerEvents: "none", position: "absolute", right: "-140px", top: "-90px", width: "420px", zIndex: 0 }}>
      <Box sx={{ border: "1px solid rgba(255,255,255,0.14)", borderRadius: "50%", height: "76%", left: "50%", position: "absolute", top: "50%", transform: "translate(-50%,-50%)", width: "76%" }} />
      <OrbitDot color="#67e8f9" left="50%" size="12px" top="12%" />
      <OrbitDot color="#d8b4fe" left="82.9%" size="10px" top="31%" />
      <OrbitDot color="#c4b5fd" left="82.9%" size="10px" top="69%" />
      <OrbitDot color="#f9a8d4" left="50%" size="10px" top="88%" />
      <OrbitDot color="#86efac" left="17.1%" size="10px" top="69%" />
      <OrbitDot color="#fcd34d" left="17.1%" size="10px" top="31%" />
      <Box sx={{ background: "radial-gradient(circle at 35% 35%,#22d3ee,#0e7490)", borderRadius: "50%", height: "70px", left: "50%", position: "absolute", top: "50%", transform: "translate(-50%,-50%)", width: "70px" }} />
    </Box>
  );
}

// Renders a single dot on the decorative orbit.
function OrbitDot({ color, left, size, top }: { color: string; left: string; size: string; top: string }): ReactNode {
  return <Box sx={{ background: color, borderRadius: "50%", height: size, left, position: "absolute", top, transform: "translate(-50%,-50%)", width: size }} />;
}

// Renders the PersonaHub network mark.
function BrandGlyph(): ReactNode {
  return (
    <svg aria-hidden="true" fill="none" height="17" viewBox="0 0 24 24" width="17">
      <circle cx="12" cy="12" fill="#05070F" r="2.4" />
      <circle cx="5" cy="6" fill="#05070F" r="1.6" />
      <circle cx="19" cy="7" fill="#05070F" r="1.6" />
      <circle cx="6" cy="18" fill="#05070F" r="1.6" />
      <path d="M12 12L5 6M12 12L19 7M12 12L6 18" stroke="#05070F" strokeWidth="1.1" />
    </svg>
  );
}

// Renders the colored Google logo used by the design source.
function GoogleGlyph(): ReactNode {
  return (
    <svg aria-hidden="true" height="16" viewBox="0 0 48 48" width="16">
      <path d="M43.6 20.5H24v8h11.3c-1.6 4.6-6 8-11.3 8-6.6 0-12-5.4-12-12s5.4-12 12-12c3.1 0 5.9 1.2 8 3.1l6-6C34.6 5.1 29.6 3 24 3 12.4 3 3 12.4 3 24s9.4 21 21 21 21-9.4 21-21c0-1.4-.1-2.7-.4-3.5z" fill="#FFC107" />
      <path d="M6.3 14.7l6.6 4.8C14.6 15.1 18.9 12 24 12c3.1 0 5.9 1.2 8 3.1l6-6C34.6 5.1 29.6 3 24 3 16.3 3 9.6 7.3 6.3 14.7z" fill="#FF3D00" />
      <path d="M24 45c5.5 0 10.5-2.1 14.3-5.6l-6.6-5.4C29.7 35.9 27 37 24 37c-5.3 0-9.7-3.4-11.3-8.1l-6.6 5.1C9.5 40.6 16.2 45 24 45z" fill="#4CAF50" />
      <path d="M43.6 20.5H24v8h11.3c-.8 2.3-2.2 4.3-4.1 5.7l6.6 5.4C39.9 37 44 31.1 44 24c0-1.4-.1-2.7-.4-3.5z" fill="#1976D2" />
    </svg>
  );
}

// Renders one of the five feature glyphs from the design source.
function FeatureGlyph({ iconKey }: { iconKey: LandingFeature["iconKey"] }): ReactNode {
  if (iconKey === "import") {
    return (
      <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
        <path d="M12 3v11M7.5 10.5L12 15l4.5-4.5" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <path d="M4 19h16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }
  if (iconKey === "bind") {
    return (
      <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
        <circle cx="9" cy="12" r="5" stroke="currentColor" strokeWidth="2" />
        <circle cx="15" cy="12" r="5" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  if (iconKey === "build") {
    return (
      <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
        <polygon points="12 3 21 8 12 13 3 8 12 3" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <polyline points="3 16 12 21 21 16" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
      </svg>
    );
  }
  if (iconKey === "preview") {
    return (
      <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
        <path d="M2 12s4-7 10-7 10 7 10 7-4 7-10 7-10-7-10-7z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
        <circle cx="12" cy="12" r="3" stroke="currentColor" strokeWidth="2" />
      </svg>
    );
  }
  return (
    <svg aria-hidden="true" fill="none" height="16" viewBox="0 0 24 24" width="16">
      <path d="M21 15a2 2 0 01-2 2H8l-5 4V6a2 2 0 012-2h14a2 2 0 012 2z" stroke="currentColor" strokeLinecap="round" strokeLinejoin="round" strokeWidth="2" />
    </svg>
  );
}

const navButtonSx = {
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: "9px",
  color: "#F5F7FB",
  fontFamily: "Manrope, sans-serif",
  fontSize: "13px",
  fontWeight: 600,
  lineHeight: 1,
  minWidth: "auto",
  px: "16px",
  py: "9px",
  textTransform: "none",
  whiteSpace: "nowrap",
  "&:hover": { background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.22)" }
} as const;

const navPrimaryButtonSx = {
  ...navButtonSx,
  background: "linear-gradient(135deg,#14b8a6,#22d3ee)",
  border: "none",
  boxShadow: "0 4px 18px rgba(34,211,238,0.35)",
  color: "#05070F",
  fontWeight: 700,
  px: "18px",
  "&:hover": { background: "linear-gradient(135deg,#2dd4bf,#67e8f9)", boxShadow: "0 6px 22px rgba(34,211,238,0.4)" }
} as const;

const heroPrimaryButtonSx = {
  background: "linear-gradient(135deg,#14b8a6,#22d3ee)",
  border: "none",
  borderRadius: "11px",
  boxShadow: "0 8px 26px rgba(34,211,238,0.35)",
  color: "#05070F",
  fontFamily: "Manrope, sans-serif",
  fontSize: "14.5px",
  fontWeight: 700,
  lineHeight: 1,
  minWidth: "auto",
  px: "24px",
  py: "13px",
  textTransform: "none",
  "&:hover": { background: "linear-gradient(135deg,#2dd4bf,#67e8f9)", boxShadow: "0 10px 30px rgba(34,211,238,0.42)" }
} as const;

const heroButtonSx = {
  background: "transparent",
  border: "1px solid rgba(255,255,255,0.16)",
  borderRadius: "11px",
  color: "#F5F7FB",
  fontFamily: "Manrope, sans-serif",
  fontSize: "14px",
  fontWeight: 600,
  lineHeight: 1,
  minWidth: "auto",
  px: "22px",
  py: "13px",
  textTransform: "none",
  "&:hover": { background: "rgba(255,255,255,0.04)", borderColor: "rgba(255,255,255,0.24)" }
} as const;

const trustChipSx = {
  background: "rgba(255,255,255,0.04)",
  border: "1px solid rgba(255,255,255,0.1)",
  borderRadius: "999px",
  color: "#9aa3b5",
  fontSize: "11px",
  fontWeight: 600,
  px: "12px",
  py: "5px",
  whiteSpace: "nowrap"
} as const;

const errorNoticeSx = {
  background: "rgba(248,113,113,0.1)",
  border: "1px solid rgba(248,113,113,0.3)",
  borderRadius: "9px",
  color: "#fca5a5",
  mb: "16px",
  px: "12px",
  py: "10px"
} as const;

const infoNoticeSx = {
  background: "rgba(34,211,238,0.1)",
  border: "1px solid rgba(34,211,238,0.28)",
  borderRadius: "9px",
  color: "#67e8f9",
  mb: "16px",
  px: "12px",
  py: "10px"
} as const;

const emailFieldSx = {
  mb: "8px",
  "& .MuiOutlinedInput-root": {
    background: "rgba(255,255,255,0.05)",
    borderRadius: "10px",
    color: "#F5F7FB",
    fontFamily: "Manrope, sans-serif",
    fontSize: "13.5px",
    "& fieldset": { borderColor: "rgba(255,255,255,0.14)" },
    "&:hover fieldset": { borderColor: "rgba(255,255,255,0.22)" },
    "&.Mui-focused fieldset": { borderColor: "rgba(34,211,238,0.55)", borderWidth: "1px" }
  },
  "& .MuiInputBase-input": {
    height: "auto",
    px: "13px",
    py: "11px"
  },
  "& input::placeholder": {
    color: "#5a6478",
    opacity: 1
  }
} as const;

const emailButtonSx = {
  background: "linear-gradient(135deg,#14b8a6,#22d3ee)",
  borderRadius: "10px",
  color: "#05070F",
  fontFamily: "Manrope, sans-serif",
  fontSize: "13.5px",
  fontWeight: 700,
  lineHeight: "18px",
  mb: "14px",
  py: "12px",
  textTransform: "none",
  "&:hover": { background: "linear-gradient(135deg,#2dd4bf,#67e8f9)" }
} as const;

const dividerSx = {
  borderColor: "rgba(255,255,255,0.1)",
  color: "#5a6478",
  fontSize: "11px",
  mb: "14px",
  "&::before, &::after": { borderColor: "rgba(255,255,255,0.1)" }
} as const;

const googleButtonSx = {
  background: "#131314",
  border: "1px solid rgba(255,255,255,0.18)",
  borderRadius: "10px",
  color: "#F5F7FB",
  fontFamily: "Manrope, sans-serif",
  fontSize: "13.5px",
  fontWeight: 600,
  lineHeight: 1,
  mb: "10px",
  py: "11px",
  textTransform: "none",
  "&:hover": { background: "#17191c", borderColor: "rgba(255,255,255,0.26)" },
  "& .MuiButton-startIcon": { mr: "10px" }
} as const;

const switchButtonSx = {
  color: "#67e8f9",
  fontFamily: "Manrope, sans-serif",
  fontSize: "12.5px",
  lineHeight: 1.2,
  minWidth: "auto",
  p: 0,
  textDecoration: "underline",
  textTransform: "none",
  textUnderlineOffset: "2px",
  "&:hover": { background: "transparent", color: "#a5f3fc", textDecoration: "underline" }
} as const;
