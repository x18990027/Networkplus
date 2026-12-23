import com.sun.source.tree.*;
import com.sun.source.util.*;
import javax.tools.*;
import java.io.*;
import java.nio.charset.StandardCharsets;
import java.util.*;
import java.util.stream.Collectors;

// 只解析语法树，不编译业务项目，也不执行注解处理器。
public final class RouteIndex {
    private static final Set<String> MAPPINGS = Set.of("RequestMapping", "PostMapping",
            "GetMapping", "PutMapping", "DeleteMapping", "PatchMapping");

    static String simple(String name) {
        return name.substring(name.lastIndexOf('.') + 1);
    }

    static AnnotationTree find(ModifiersTree mods, Set<String> names) {
        for (AnnotationTree a : mods.getAnnotations())
            if (names.contains(simple(a.getAnnotationType().toString()))) return a;
        return null;
    }

    static List<String> values(AnnotationTree a, String key) {
        if (a == null) return List.of("");
        for (ExpressionTree arg : a.getArguments()) {
            String name = "value";
            if (arg instanceof AssignmentTree) {
                AssignmentTree assignment = (AssignmentTree) arg;
                name = assignment.getVariable().toString();
                arg = assignment.getExpression();
            }
            if (!name.equals(key) && !(key.equals("path") && name.equals("value"))) continue;
            List<? extends ExpressionTree> expressions = arg instanceof NewArrayTree
                    ? ((NewArrayTree) arg).getInitializers() : List.of(arg);
            List<String> result = new ArrayList<>();
            for (ExpressionTree expression : expressions) {
                if (expression instanceof LiteralTree)
                    result.add(((LiteralTree) expression).getValue().toString());
                else if (key.equals("method"))
                    result.add(simple(expression.toString()));
            }
            // 常量表达式无法静态确定时跳过，避免把未知路径误认为根路径。
            return result;
        }
        return List.of("");
    }

    static List<String> verbs(AnnotationTree a) {
        if (a == null) return List.of("");
        String name = simple(a.getAnnotationType().toString());
        if (name.equals("RequestMapping")) return values(a, "method");
        return List.of(name.replace("Mapping", "").toUpperCase(Locale.ROOT));
    }

    public static void main(String[] args) throws Exception {
        System.setOut(new PrintStream(System.out, true, StandardCharsets.UTF_8));
        String[] packages = args.length > 0 && !args[0].isEmpty() ? args[0].split(",") : new String[0];
        List<String> paths = new BufferedReader(new InputStreamReader(System.in, StandardCharsets.UTF_8))
                .lines().collect(Collectors.toList());
        JavaCompiler compiler = ToolProvider.getSystemJavaCompiler();
        try (StandardJavaFileManager files = compiler.getStandardFileManager(null, null, StandardCharsets.UTF_8)) {
            JavacTask task = (JavacTask) compiler.getTask(null, files, null, List.of("-proc:none"), null,
                    files.getJavaFileObjectsFromStrings(paths));
            SourcePositions positions = Trees.instance(task).getSourcePositions();
            for (CompilationUnitTree unit : task.parse()) {
                // 按实际 package 声明匹配，避免 com.example.order 误选 orders。
                String pkg = String.valueOf(unit.getPackageName());
                if (packages.length > 0 && Arrays.stream(packages).noneMatch(
                        scope -> pkg.equals(scope) || pkg.startsWith(scope + "."))) continue;
                for (Tree type : unit.getTypeDecls()) {
                    if (!(type instanceof ClassTree)) continue;
                    ClassTree cls = (ClassTree) type;
                    if (find(cls.getModifiers(), Set.of("RestController", "Controller")) == null) continue;
                    AnnotationTree base = find(cls.getModifiers(), MAPPINGS);
                    for (Tree member : cls.getMembers()) {
                        if (!(member instanceof MethodTree)) continue;
                        MethodTree method = (MethodTree) member;
                        AnnotationTree route = find(method.getModifiers(), MAPPINGS);
                        if (route == null) continue;
                        AnnotationTree doc = find(method.getModifiers(), Set.of("ApiOperation", "Operation"));
                        String title = values(doc, doc != null && simple(doc.getAnnotationType().toString())
                                .equals("Operation") ? "summary" : "value").stream().findFirst().orElse("");
                        long pos = positions.getStartPosition(unit, method.getReturnType());
                        long line = unit.getLineMap().getLineNumber(pos);
                        for (String prefix : values(base, "path"))
                            for (String suffix : values(route, "path"))
                                for (String verb : verbs(route)) {
                                    String path = ("/" + prefix + "/" + suffix).replaceAll("/+", "/").replaceFirst("(?<=.)/$", "");
                                    if (path.contains("${")) continue;
                                    if (verb.isEmpty()) verb = String.join(",", verbs(base));
                                    System.out.println(String.join("\t", new File(unit.getSourceFile().toUri()).getPath(),
                                            String.valueOf(line), verb, path, cls.getSimpleName() + "." + method.getName(),
                                            title.replaceAll("\\s+", " ")));
                                }
                    }
                }
            }
        }
    }
}
