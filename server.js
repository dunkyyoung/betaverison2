const express = require("express");
const cors = require("cors");
const fs = require("fs").promises;
const path = require("path");
const bcrypt = require("bcryptjs");
const jwt = require("jsonwebtoken");

const app = express();
const PORT = 5000;
const SECRET_KEY = "studyflow-secret-key-2024";

// Middleware
app.use(cors());
app.use(express.json());

// База данных (JSON файлы)
const DB_PATH = path.join(__dirname, "db");
const TASKS_FILE = path.join(DB_PATH, "tasks.json");
const USERS_FILE = path.join(DB_PATH, "users.json");

// Инициализация БД
async function initDatabase() {
    try {
        await fs.mkdir(DB_PATH, { recursive: true });
        
        try {
            await fs.access(TASKS_FILE);
        } catch {
            await fs.writeFile(TASKS_FILE, JSON.stringify([]));
        }
        
        try {
            await fs.access(USERS_FILE);
        } catch {
            const hashedPassword = await bcrypt.hash("admin123", 10);
            const defaultUser = {
                id: 1,
                username: "admin",
                email: "admin@studyflow.com",
                password: hashedPassword,
                createdAt: new Date().toISOString()
            };
            await fs.writeFile(USERS_FILE, JSON.stringify([defaultUser]));
        }
        
        console.log(" База данных инициализирована");
    } catch (error) {
        console.error(" Ошибка инициализации БД:", error);
    }
}

// ========== ВСПОМОГАТЕЛЬНЫЕ ФУНКЦИИ ==========
async function readTasks() {
    const data = await fs.readFile(TASKS_FILE, "utf8");
    return JSON.parse(data);
}

async function writeTasks(tasks) {
    await fs.writeFile(TASKS_FILE, JSON.stringify(tasks, null, 2));
}

async function readUsers() {
    const data = await fs.readFile(USERS_FILE, "utf8");
    return JSON.parse(data);
}

async function writeUsers(users) {
    await fs.writeFile(USERS_FILE, JSON.stringify(users, null, 2));
}

// ========== MIDDLEWARE АУТЕНТИФИКАЦИИ ==========
function authenticateToken(req, res, next) {
    const authHeader = req.headers["authorization"];
    const token = authHeader && authHeader.split(" ")[1];
    
    if (!token) {
        return res.status(401).json({ success: false, error: "Токен не предоставлен" });
    }
    
    jwt.verify(token, SECRET_KEY, (err, user) => {
        if (err) {
            return res.status(403).json({ success: false, error: "Неверный токен" });
        }
        req.user = user;
        next();
    });
}

// ========== API РОУТЫ ==========

// 1. Регистрация
app.post("/api/register", async (req, res) => {
    try {
        const { username, email, password } = req.body;
        
        if (!username || !email || !password) {
            return res.status(400).json({ 
                success: false, 
                error: "Все поля обязательны" 
            });
        }
        
        const users = await readUsers();
        const userExists = users.find(u => u.email === email || u.username === username);
        
        if (userExists) {
            return res.status(400).json({ 
                success: false, 
                error: "Пользователь уже существует" 
            });
        }
        
        const hashedPassword = await bcrypt.hash(password, 10);
        const newUser = {
            id: Date.now(),
            username,
            email,
            password: hashedPassword,
            createdAt: new Date().toISOString()
        };
        
        users.push(newUser);
        await writeUsers(users);
        
        // Генерируем токен
        const token = jwt.sign(
            { userId: newUser.id, username: newUser.username },
            SECRET_KEY,
            { expiresIn: "7d" }
        );
        
        res.json({
            success: true,
            message: "Регистрация успешна",
            token,
            user: {
                id: newUser.id,
                username: newUser.username,
                email: newUser.email
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 2. Логин
app.post("/api/login", async (req, res) => {
    try {
        const { email, password } = req.body;
        
        const users = await readUsers();
        const user = users.find(u => u.email === email);
        
        if (!user) {
            return res.status(401).json({ 
                success: false, 
                error: "Неверный email или пароль" 
            });
        }
        
        const validPassword = await bcrypt.compare(password, user.password);
        if (!validPassword) {
            return res.status(401).json({ 
                success: false, 
                error: "Неверный email или пароль" 
            });
        }
        
        const token = jwt.sign(
            { userId: user.id, username: user.username },
            SECRET_KEY,
            { expiresIn: "7d" }
        );
        
        res.json({
            success: true,
            message: "Вход выполнен",
            token,
            user: {
                id: user.id,
                username: user.username,
                email: user.email
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 3. Получить все задачи (с фильтрацией)
app.get("/api/tasks", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const { priority, status, subject } = req.query;
        
        let tasks = await readTasks();
        tasks = tasks.filter(task => task.userId === userId);
        
        // Фильтрация
        if (priority) {
            tasks = tasks.filter(task => task.priority === priority);
        }
        if (status) {
            tasks = tasks.filter(task => task.status === status);
        }
        if (subject) {
            tasks = tasks.filter(task => task.subject === subject);
        }
        
        res.json({
            success: true,
            count: tasks.length,
            data: tasks
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 4. Создать задачу
app.post("/api/tasks", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const taskData = req.body;
        
        const newTask = {
            id: Date.now(),
            userId,
            ...taskData,
            createdAt: new Date().toISOString(),
            updatedAt: new Date().toISOString()
        };
        
        const tasks = await readTasks();
        tasks.push(newTask);
        await writeTasks(tasks);
        
        res.json({
            success: true,
            message: "Задача создана",
            data: newTask
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 5. Обновить задачу
app.put("/api/tasks/:id", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const taskId = parseInt(req.params.id);
        const updates = req.body;
        
        let tasks = await readTasks();
        const taskIndex = tasks.findIndex(t => t.id === taskId && t.userId === userId);
        
        if (taskIndex === -1) {
            return res.status(404).json({ 
                success: false, 
                error: "Задача не найдена" 
            });
        }
        
        tasks[taskIndex] = {
            ...tasks[taskIndex],
            ...updates,
            updatedAt: new Date().toISOString()
        };
        
        await writeTasks(tasks);
        
        res.json({
            success: true,
            message: "Задача обновлена",
            data: tasks[taskIndex]
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 6. Удалить задачу
app.delete("/api/tasks/:id", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const taskId = parseInt(req.params.id);
        
        let tasks = await readTasks();
        const initialLength = tasks.length;
        tasks = tasks.filter(t => !(t.id === taskId && t.userId === userId));
        
        if (tasks.length === initialLength) {
            return res.status(404).json({ 
                success: false, 
                error: "Задача не найдена" 
            });
        }
        
        await writeTasks(tasks);
        
        res.json({
            success: true,
            message: "Задача удалена"
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 7. Полная статистика
app.get("/api/stats", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const tasks = await readTasks();
        const userTasks = tasks.filter(t => t.userId === userId);
        
        const totalTasks = userTasks.length;
        const completedTasks = userTasks.filter(t => t.status === "completed").length;
        const pendingTasks = totalTasks - completedTasks;
        
        // Задачи по приоритету
        const highPriority = userTasks.filter(t => t.priority === "high").length;
        const mediumPriority = userTasks.filter(t => t.priority === "medium").length;
        const lowPriority = userTasks.filter(t => t.priority === "low").length;
        
        // Задачи с дедлайнами
        const tasksWithDeadline = userTasks.filter(t => t.deadline);
        const overdueTasks = tasksWithDeadline.filter(t => {
            return t.status !== "completed" && new Date(t.deadline) < new Date();
        }).length;
        
        // Расчет эффективности
        let totalEffort = userTasks.reduce((sum, task) => sum + (task.effort || 0), 0);
        let efficiencyScore = totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0;
        
        // Streak (дней подряд с выполненными задачами)
        const today = new Date();
        const lastWeek = new Date(today.getTime() - 7 * 24 * 60 * 60 * 1000);
        
        const recentCompleted = userTasks.filter(t => 
            t.status === "completed" && new Date(t.completedAt) > lastWeek
        );
        
        const completedDates = [...new Set(
            recentCompleted.map(t => new Date(t.completedAt).toDateString())
        )];
        
        const streakDays = completedDates.length;
        
        res.json({
            success: true,
            data: {
                totalTasks,
                completedTasks,
                pendingTasks,
                highPriority,
                mediumPriority,
                lowPriority,
                overdueTasks,
                totalEffort,
                efficiencyScore,
                streakDays,
                completionRate: totalTasks > 0 ? Math.round((completedTasks / totalTasks) * 100) : 0,
                averageCompletionTime: "24ч",
                workloadScore: Math.min(100, Math.round(totalEffort / (totalTasks || 1) * 10))
            }
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 8. Получить напоминания
app.get("/api/reminders", authenticateToken, async (req, res) => {
    try {
        const { userId } = req.user;
        const tasks = await readTasks();
        const now = new Date();
        
        const reminders = tasks.filter(task => {
            if (task.userId !== userId || task.status === "completed" || !task.deadline) {
                return false;
            }
            
            const deadline = new Date(task.deadline);
            const reminderDays = parseInt(task.reminder || "0");
            
            if (reminderDays > 0) {
                const reminderDate = new Date(deadline);
                reminderDate.setDate(reminderDate.getDate() - reminderDays);
                
                const diffDays = Math.ceil((deadline - now) / (1000 * 60 * 60 * 24));
                return diffDays <= reminderDays && diffDays >= 0;
            }
            
            return false;
        });
        
        res.json({
            success: true,
            count: reminders.length,
            data: reminders.map(task => ({
                id: task.id,
                title: task.title,
                deadline: task.deadline,
                priority: task.priority,
                daysLeft: Math.ceil((new Date(task.deadline) - now) / (1000 * 60 * 60 * 24))
            }))
        });
    } catch (error) {
        res.status(500).json({ success: false, error: error.message });
    }
});

// 9. Проверка здоровья
app.get("/api/health", (req, res) => {
    res.json({ 
        status: "ok", 
        message: "StudyFlow API работает!",
        version: "2.0.0",
        timestamp: new Date().toISOString(),
        endpoints: [
            "/api/register",
            "/api/login", 
            "/api/tasks",
            "/api/stats",
            "/api/reminders"
        ]
    });
});

// ========== ОТДАЧА СТАТИЧЕСКИХ ФАЙЛОВ ==========
// Раздаем статические файлы (HTML, CSS, JS, изображения) из текущей папки
app.use(express.static(__dirname));

// Все GET-запросы (кроме API) отправляем на index.html
app.get('*', (req, res) => {
    if (!req.path.startsWith('/api')) {
        res.sendFile(path.join(__dirname, 'index.html'));
    }
});

// ========== ЗАПУСК СЕРВЕРА ==========
async function startServer() {
    await initDatabase();
    
    app.listen(PORT, () => {
        console.log("\n" + "=".repeat(50));
        console.log(" StudyFlow Pro Server запущен!");
        console.log(` Порт: ${PORT}`);
        console.log(" URL: http://localhost:" + PORT);
        console.log("\n Доступные эндпоинты:");
        console.log("   GET  /api/health     - Проверка работы");
        console.log("   POST /api/register   - Регистрация");
        console.log("   POST /api/login      - Авторизация");
        console.log("   GET  /api/tasks      - Все задачи");
        console.log("   POST /api/tasks      - Создать задачу");
        console.log("   PUT  /api/tasks/:id  - Обновить задачу");
        console.log("   DEL  /api/tasks/:id  - Удалить задачу");
        console.log("   GET  /api/stats      - Статистика");
        console.log("   GET  /api/reminders  - Напоминания");
        console.log("=".repeat(50) + "\n");
        
        console.log(" Тестовый пользователь:");
        console.log("   Email: admin@studyflow.com");
        console.log("   Пароль: admin123");
    });
}

startServer();
