const make = (id, title, modules, lessons) => ({ id, title, modules: Array.from({ length: modules }, (_, m) => ({ name: `Module ${m + 1}`, lessons: Array.from({ length: lessons }, (_, l) => `Lesson ${m + 1}.${l + 1}`) })) });
export const courses = [make(1, 'Welcome week', 1, 3), make(2, 'Using the till', 2, 2), make(3, 'Food safety, full certificate', 11, 9)];
