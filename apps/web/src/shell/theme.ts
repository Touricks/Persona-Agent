// MUI theme tokens for the PersonaMemory Observatory shell.

import { createTheme } from "@mui/material/styles";

export const shellTheme = createTheme({
  palette: {
    mode: "dark",
    background: {
      default: "#05070f",
      paper: "rgba(12, 16, 32, 0.72)"
    },
    primary: {
      main: "#22d3ee",
      dark: "#0e7490",
      light: "#67e8f9",
      contrastText: "#05070f"
    },
    secondary: {
      main: "#a855f7",
      dark: "#6d28d9",
      light: "#d8b4fe",
      contrastText: "#05070f"
    },
    warning: {
      main: "#f59e0b",
      light: "#fcd34d"
    },
    success: {
      main: "#2dd4bf",
      light: "#5eead4"
    },
    error: {
      main: "#f87171",
      light: "#fca5a5"
    },
    text: {
      primary: "#f5f7fb",
      secondary: "#aab2c3"
    },
    divider: "rgba(255, 255, 255, 0.10)"
  },
  shape: {
    borderRadius: 10
  },
  typography: {
    fontFamily:
      'Manrope, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: {
      fontFamily: '"Space Grotesk", Manrope, ui-sans-serif, system-ui, sans-serif',
      fontSize: "2.05rem",
      lineHeight: 1.18,
      fontWeight: 700,
      letterSpacing: 0
    },
    h2: {
      fontFamily: '"Space Grotesk", Manrope, ui-sans-serif, system-ui, sans-serif',
      fontSize: "1.35rem",
      lineHeight: 1.25,
      fontWeight: 700,
      letterSpacing: 0
    },
    h3: {
      fontSize: "1.05rem",
      lineHeight: 1.3,
      fontWeight: 800,
      letterSpacing: 0
    },
    button: {
      textTransform: "none",
      letterSpacing: 0,
      fontWeight: 800
    }
  },
  components: {
    MuiCssBaseline: {
      styleOverrides: {
        body: {
          background:
            "linear-gradient(135deg, #05070f 0%, #090b18 55%, #0e1024 100%)",
          color: "#f5f7fb"
        }
      }
    },
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 18,
          border: "1px solid rgba(34, 211, 238, 0.18)",
          backgroundColor: "rgba(12, 16, 32, 0.72)",
          backgroundImage: "none",
          boxShadow: "0 24px 60px rgba(0, 0, 0, 0.36)",
          backdropFilter: "blur(18px)"
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 10,
          minHeight: 38,
          "&.MuiButton-containedPrimary": {
            background: "linear-gradient(135deg, #14b8a6, #22d3ee)",
            boxShadow: "0 8px 26px rgba(34, 211, 238, 0.32)",
            color: "#05070f",
            "&:hover": {
              background: "linear-gradient(135deg, #2dd4bf, #67e8f9)",
              boxShadow: "0 10px 30px rgba(34, 211, 238, 0.42)"
            }
          }
        },
        outlined: {
          borderColor: "rgba(255, 255, 255, 0.16)",
          color: "#f5f7fb",
          "&:hover": {
            borderColor: "rgba(34, 211, 238, 0.44)",
            backgroundColor: "rgba(34, 211, 238, 0.08)"
          }
        }
      }
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 999,
          fontWeight: 800
        }
      }
    },
    MuiDialog: {
      styleOverrides: {
        paper: {
          borderRadius: 20,
          border: "1px solid rgba(34, 211, 238, 0.25)",
          backgroundColor: "#0e1024",
          backgroundImage: "none",
          boxShadow: "0 30px 80px rgba(0, 0, 0, 0.55)"
        }
      }
    },
    MuiTextField: {
      styleOverrides: {
        root: {
          "& .MuiOutlinedInput-root": {
            borderRadius: 10,
            backgroundColor: "rgba(255, 255, 255, 0.05)"
          }
        }
      }
    }
  }
});
