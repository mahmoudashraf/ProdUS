import { IconButton, Avatar, Menu, MenuItem, Divider, Typography, Box } from '@mui/material';
import {
  IconLogout,
  IconSettings,
  IconPalette,
  IconLanguage,
  IconCheck,
} from '@tabler/icons-react';
import { useState } from 'react';

import useAuth from '@/hooks/useAuth';
import useConfig from '@/hooks/useConfig';

import Customization from '../../Customization';

const languages = { en: 'English', fr: 'Français', ro: 'Română', zh: '中文' };
export default function OwnerAccount({
  onEdit,
  onLogout,
}: {
  onEdit: () => void;
  onLogout: () => void;
}) {
  const { user } = useAuth();
  const { locale, onChangeLocale } = useConfig();
  const [anchor, setAnchor] = useState<HTMLElement | null>(null);
  const [language, setLanguage] = useState(false);
  const [appearance, setAppearance] = useState(false);
  const initials = (
    (user?.firstName?.[0] || '') + (user?.lastName?.[0] || '') ||
    user?.email?.[0] ||
    'P'
  ).toUpperCase();
  const close = () => {
    setAnchor(null);
    setLanguage(false);
  };
  return (
    <>
      <IconButton
        aria-label="Account menu"
        aria-haspopup="menu"
        aria-expanded={!!anchor}
        onClick={e => setAnchor(e.currentTarget)}
        sx={{ p: 0.5 }}
      >
        <Avatar
          sx={{
            background: 'var(--owner-warm)',
            color: 'var(--owner-accent)',
            width: 36,
            height: 36,
            fontWeight: 700,
            fontSize: 14,
          }}
        >
          {initials}
        </Avatar>
      </IconButton>
      <Menu
        open={!!anchor}
        anchorEl={anchor}
        onClose={close}
        anchorOrigin={{ horizontal: 'right', vertical: 'bottom' }}
        transformOrigin={{ horizontal: 'right', vertical: 'top' }}
        slotProps={{
          paper: {
            sx: {
              minWidth: 240,
              maxWidth: 'min(330px,calc(100vw - 32px))',
              '& .MuiMenuItem-root': { gap: 1.5, minHeight: 44 },
            },
          },
        }}
      >
        <Box sx={{ px: 2, py: 1, overflowWrap: 'anywhere' }}>
          <Typography fontWeight={700}>
            {[user?.firstName, user?.lastName].filter(Boolean).join(' ')}
          </Typography>
          <Typography color="text.secondary" variant="body2">
            {user?.email}
          </Typography>
        </Box>
        <Divider />
        <MenuItem
          onClick={() => {
            close();
            onEdit();
          }}
        >
          <IconSettings size={19} />
          Account settings
        </MenuItem>
        <MenuItem
          onClick={() => {
            close();
            setAppearance(true);
          }}
        >
          <IconPalette size={19} />
          Display settings
        </MenuItem>
        <MenuItem aria-expanded={language} onClick={() => setLanguage(!language)}>
          <IconLanguage size={19} />
          Language
        </MenuItem>
        {language &&
          Object.entries(languages).map(([code, name]) => (
            <MenuItem
              key={code}
              selected={locale === code}
              onClick={() => {
                onChangeLocale(code);
                close();
              }}
              sx={{ pl: 6 }}
            >
              {name}
              {locale === code && <IconCheck size={17} />}
            </MenuItem>
          ))}
        <Divider />
        <MenuItem
          onClick={() => {
            close();
            onLogout();
          }}
        >
          <IconLogout size={19} />
          Sign out
        </MenuItem>
      </Menu>
      <Customization controlled={{ open: appearance, close: () => setAppearance(false) }} />
    </>
  );
}
