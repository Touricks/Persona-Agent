// MUI theme tokens for the PersonaMemory operational shell.

import { createTheme } from "@mui/material/styles";

export const shellTheme = createTheme({
  palette: {
    mode: "light",
    background: {
      default: "#f7f8f5",
      paper: "#ffffff"
    },
    primary: {
      main: "#1f6f68",
      dark: "#164f4a",
      light: "#d8ece8"
    },
    secondary: {
      main: "#8b4a62",
      dark: "#69344a",
      light: "#f2dce5"
    },
    warning: {
      main: "#a87322"
    },
    text: {
      primary: "#18211f",
      secondary: "#52615c"
    },
    divider: "#dfe5dd"
  },
  shape: {
    borderRadius: 8
  },
  typography: {
    fontFamily:
      'Inter, ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif',
    h1: {
      fontSize: "2rem",
      lineHeight: 1.2,
      fontWeight: 700,
      letterSpacing: 0
    },
    h2: {
      fontSize: "1.4rem",
      lineHeight: 1.25,
      fontWeight: 700,
      letterSpacing: 0
    },
    h3: {
      fontSize: "1.1rem",
      lineHeight: 1.3,
      fontWeight: 700,
      letterSpacing: 0
    },
    button: {
      textTransform: "none",
      letterSpacing: 0,
      fontWeight: 700
    }
  },
  components: {
    MuiCard: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          border: "1px solid #dfe5dd",
          boxShadow: "none"
        }
      }
    },
    MuiButton: {
      styleOverrides: {
        root: {
          borderRadius: 8
        }
      }
    },
    MuiChip: {
      styleOverrides: {
        root: {
          borderRadius: 8,
          fontWeight: 700
        }
      }
    }
  }
});
