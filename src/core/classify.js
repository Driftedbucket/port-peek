// Sorts a process into one of three groups:
//   dev     a server you run while working on a project
//   app     a database, tool or desktop app
//   system  part of the operating system

const RUNTIMES = /^(node|bun|deno|python[\d.]*|pythonw|py|java|javaw|php|php-cgi|ruby|dotnet|go|cargo|perl|beam|erl|elixir|uvicorn|gunicorn|flask|hugo|caddy|air)$/;

const KNOWN = {
  mysqld: 'MySQL', mariadbd: 'MariaDB', postgres: 'PostgreSQL', 'redis-server': 'Redis', mongod: 'MongoDB',
  sqlservr: 'SQL Server', memcached: 'Memcached', nginx: 'nginx', httpd: 'Apache', apache2: 'Apache',
  ollama: 'Ollama', rabbitmq: 'RabbitMQ', code: 'VS Code', cursor: 'Cursor', adb: 'Android Debug Bridge',
  'vmware-authd': 'VMware', 'onedrive.sync.service': 'OneDrive', onedrive: 'OneDrive', spotify: 'Spotify',
  spotifylauncher: 'Spotify', steam: 'Steam', discord: 'Discord', 'com.docker.backend': 'Docker',
  wslrelay: 'WSL', dockerd: 'Docker', 'docker-proxy': 'Docker', idea64: 'IntelliJ IDEA', controlcenter: 'Control Center',
};

const SYSTEM_NAMES = new Set([
  'system', 'system idle process', 'registry', 'svchost', 'lsass', 'wininit', 'winlogon', 'services', 'spoolsv', 'csrss',
  'smss', 'lsaiso', 'launchd', 'systemd', 'systemd-resolve', 'init', 'rapportd', 'mdnsresponder', 'sshd', 'cupsd',
]);
const SYSTEM_DIRS = /^([a-z]:\\windows\\|\/usr\/libexec\/|\/system\/|\/sbin\/|\/usr\/sbin\/|\/lib\/systemd\/|\/usr\/lib\/systemd\/)/;
const INSTALLED_DIRS = /^([a-z]:\\(program files|program files \(x86\)|programdata)\\|\/applications\/|\/usr\/|\/opt\/|\/snap\/)|\\appdata\\/;
// `go run` builds into a temp folder, which on Windows is inside AppData.
const GO_RUN = /[\\/]go-build/;

const baseName = (name) => (name || '').toLowerCase().replace(/\.exe$/, '');

function groupOf({ name, exe }) {
  const base = baseName(name);
  const file = (exe || '').toLowerCase();
  if (RUNTIMES.test(base) || GO_RUN.test(file)) return 'dev';
  if (SYSTEM_NAMES.has(base) || SYSTEM_DIRS.test(file)) return 'system';
  if (KNOWN[base] || !file || INSTALLED_DIRS.test(file)) return 'app';
  return 'dev'; // a program built somewhere in your own folders
}

function friendlyName(name) {
  return KNOWN[baseName(name)] || (name || 'Unknown process').replace(/\.exe$/i, '');
}

const isDocker = (name) => /^(com\.docker\.|dockerd$|docker-proxy$|wslrelay$|vpnkit)/.test(baseName(name));

module.exports = { groupOf, friendlyName, baseName, isDocker };
