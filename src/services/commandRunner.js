import spawn from 'cross-spawn';
import { logger } from '../utils/logger.js';

const MAX_LOG_OUTPUT_CHARS = 4000;

export function runCommand(command, args, options = {}) {
  return new Promise((resolve, reject) => {
    const startedAt = Date.now();
    logger.debug('Starting command', {
      command,
      args,
      cwd: options.cwd
    });

    const childEnv = {
      ...process.env,
      PYTHONIOENCODING: process.env.PYTHONIOENCODING || 'utf-8',
      PYTHONUTF8: process.env.PYTHONUTF8 || '1',
      ...(options.env || {})
    };

    for (const variableName of options.unsetEnv || []) {
      delete childEnv[variableName];
    }

    const child = spawn(command, args, {
      cwd: options.cwd,
      env: childEnv,
      shell: false,
      windowsHide: true
    });

    let stdout = '';
    let stderr = '';

    child.stdout.on('data', (chunk) => {
      stdout += chunk.toString();
    });

    child.stderr.on('data', (chunk) => {
      stderr += chunk.toString();
    });

    child.stdin.end(options.input ?? undefined);

    child.on('error', (error) => {
      const commandError = createCommandError(command, error);
      logger.error('Command launch failed', {
        command,
        args,
        durationMs: Date.now() - startedAt,
        error: commandError
      });
      reject(commandError);
    });

    child.on('close', (code) => {
      if (code === 0 || options.allowNonZero) {
        logger.debug('Command completed', {
          command,
          args,
          code,
          durationMs: Date.now() - startedAt,
          ...logOutput(stdout, stderr, options.logOutput)
        });
        resolve({ stdout, stderr, code });
        return;
      }

      const details = options.logOutput === false
        ? summarizeOutput(stderr.trim()) || `Exit code ${code}`
        : stderr.trim() || stdout.trim() || `Exit code ${code}`;
      const commandError = new Error(`${command} failed: ${details}`);
      logger.error('Command failed', {
        command,
        args,
        code,
        durationMs: Date.now() - startedAt,
        ...logOutput(stdout, stderr, options.logOutput),
        error: commandError
      });
      reject(commandError);
    });
  });
}

function logOutput(stdout, stderr, shouldLogOutput = true) {
  if (shouldLogOutput === false) {
    return {
      stdoutCharacters: stdout.length,
      stderrCharacters: stderr.length
    };
  }

  return {
    stdout: summarizeOutput(stdout),
    stderr: summarizeOutput(stderr)
  };
}

function summarizeOutput(output) {
  if (!output || output.length <= MAX_LOG_OUTPUT_CHARS) {
    return output;
  }

  return `${output.slice(0, MAX_LOG_OUTPUT_CHARS)}\n...[truncated ${output.length - MAX_LOG_OUTPUT_CHARS} characters]`;
}

function createCommandError(command, error) {
  if (error?.code === 'ENOENT') {
    return new Error(`${command} was not found on PATH. Install it or open a new terminal after updating PATH.`);
  }

  if (error?.code === 'EPERM' || error?.code === 'EACCES') {
    return new Error(`${command} could not be launched because the operating system denied permission. On Windows, this can happen when PATH points to a .bat/.cmd shim or when the server is running in a restricted process. Try running npm start from a normal PowerShell window.`);
  }

  return new Error(`Unable to run ${command}. Make sure it is installed and available on PATH. ${error.message}`);
}
