import React from 'react';
import { Box, Text, useStdout } from 'ink';
import { displayModel, fitText } from './header-utils';

interface StatusBarProps {
  status: string;
  model: string;
  tools: number;
  agents: number;
  files: number;
  tokens: number;
  platform: string;
  mode: string;
}

export const StatusBar: React.FC<StatusBarProps> = ({ status, model, tools, agents, files, tokens, platform, mode }) => {
  const { stdout } = useStdout();
  const width = stdout?.columns ?? 80;
  const narrow = width < 96;
  return (
    <Box borderStyle="single" borderColor="gray" paddingX={1} justifyContent="space-between">
      <Text color={status === 'Ready' ? 'green' : 'yellow'}>Status: {fitText(status, narrow ? 12 : 22)}</Text>
      <Text color="gray">|</Text>
      <Text color="green">{displayModel(model)}</Text>
      <Text color="gray">|</Text>
      <Text color="yellow">Tools:{tools}</Text>
      {!narrow && (<>
        <Text color="gray">|</Text>
        <Text color="magenta">Agents:{agents}</Text>
        <Text color="gray">|</Text>
        <Text color="blue">Files:{files}</Text>
        <Text color="gray">|</Text>
        <Text color="cyan">Tokens:{tokens.toLocaleString()}</Text>
      </>)}
      <Text color="gray">|</Text>
      <Text color="red">{platform}</Text>
    </Box>
  );
};

export default StatusBar;
