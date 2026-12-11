const fs = require('fs');
const path = require('path');

const dbPath = path.join(__dirname, '../../database.json');

if (!fs.existsSync(dbPath)) {
    fs.writeFileSync(dbPath, JSON.stringify({}));
}

function readDB() {
    return JSON.parse(fs.readFileSync(dbPath, 'utf8'));
}

function writeDB(data) {
    fs.writeFileSync(dbPath, JSON.stringify(data, null, 2));
}

module.exports = {
    get: (key) => readDB()[key],
    set: (key, value) => {
        const data = readDB();
        data[key] = value;
        writeDB(data);
    },
    delete: (key) => {
        const data = readDB();
        delete data[key];
        writeDB(data);
    }
};
