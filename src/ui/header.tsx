import React from 'react';
import { Box, Text, useStdout } from 'ink';
import { displayModel, fitText } from './header-utils';

interface HeaderProps {
  projectName: string;
  model: string;
  provider: string;
  platform: string;
  version: string;
  mode: string;
}

/** Rows this header occupies at a given terminal width (see render below).
 *  Compact (no vertical padding) so chat messages get the rows on phones. */
export const headerRowCount = (width: number): number => (width < 72 ? 9 : 6);

export const Header: React.FC<HeaderProps> = ({ projectName, model, provider, platform, version, mode }) => {
  const { stdout } = useStdout();
  const width = stdout?.columns ?? 80;
  const narrow = width < 72;
  const field = (label: string, value: string, color: string) => (
    <Text color="gray">
      {label}: <Text color={color}>{value}</Text>
    </Text>
  );

  return (
    <Box flexDirection="column" borderStyle="double" borderColor="cyan" paddingX={2}>
      <Box justifyContent="center">
        <Text bold color="green">
          Cod3x Code v{version} by CodexHaven
        </Text>
      </Box>
      {narrow ? (
        <Box flexDirection="column" marginTop={1}>
          {field('Project', fitText(projectName, Math.max(10, width - 16)), 'yellow')}
          {field('Model', displayModel(model, Math.max(14, width - 18)), 'green')}
          {field('Provider', fitText(provider, Math.max(10, width - 18)), 'cyan')}
          {field('Platform', platform, 'magenta')}
          {field('Mode', mode, 'blue')}
        </Box>
      ) : (
        <>
          <Box justifyContent="space-between" marginTop={1}>
            {field('Project', fitText(projectName, 26), 'yellow')}
            {field('Platform', platform, 'magenta')}
          </Box>
          <Box justifyContent="space-between">
            {field('Model', displayModel(model, 34), 'green')}
            {field('Provider', fitText(provider, 26), 'cyan')}
            {field('Mode', mode, 'blue')}
          </Box>
        </>
      )}
    </Box>
  );
};

export default Header;
