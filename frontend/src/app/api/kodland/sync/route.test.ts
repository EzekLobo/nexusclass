import { afterEach, describe, expect, it, vi } from "vitest";
import { resetKodlandTokenCache } from "@/lib/kodland-session-cache";
afterEach(() => resetKodlandTokenCache());
import { NextRequest } from "next/server";
import {
  availabilityFromTeacherTimetable,
  attachAttendanceSchedule,
  attendanceFromStudentsPayload,
  attendanceStatus,
  correctionUrlFor,
  completeGroupTimeline,
  extrasFromStudentAgenda,
  extrasFromTeacherAgenda,
  extraLessonReportWasCompleted,
  groupRecordingUrls,
  mergeExtraLessons,
  mapWithConcurrency,
  teacherCalendarWeekDates,
  POST,
} from "./route";

describe("sync diagnostics", () => {
  it("maps the official group recordings by the matching lesson id", () => {
    expect([...groupRecordingUrls([
      {
        lesson_id: 20850,
        s3_url: "https://recordings.example/m8l2",
        download_url: "https://zoom.example/m8l2",
      },
      { lesson_id: 20851, download_url: "https://zoom.example/m8l3" },
      { lesson_id: 20852, download_url: "invalid" },
    ])]).toEqual([
      ["20850", "https://recordings.example/m8l2"],
      ["20851", "https://zoom.example/m8l3"],
    ]);
  });

  it("imports the same attendance grid used by the Kodland backoffice", () => {
    const records = attendanceFromStudentsPayload([
      {
        main_info: { student_id: 3146568, full_name: "Rafael Coppola" },
        progress_info: [{ module_number: 5, lessons_data: [
          { lesson_id: 17, lesson_title: "Aula", attendance_status: 0 },
          { lesson_id: 18, lesson_number: 2, attendance_status: 1 },
          { lesson_id: 19, lesson_number: 3, attendance_status: 2 },
          { lesson_id: 20, lesson_number: 4, attendance_status: 9 },
        ] }],
      },
    ], { external_id: "66919", title: "PRM_BRA2429_TER-20" } as never);

    expect(records.map((item) => item.status)).toEqual(["ABSENT", "EXCUSED", "PRESENT", "UNKNOWN"]);
    expect(records.map((item) => item.lesson_title)).toEqual(["Aula M5.L1", "Aula M5.L2", "Aula M5.L3", "Aula M5.L4"]);
    expect(records[0].student_name).toBe("Rafael Coppola");
  });

  it("keeps the module-local code when the calendar title is generic", () => {
    const [attendance] = attendanceFromStudentsPayload([{
      main_info: { student_id: 3146568, full_name: "Rafael Coppola" },
      progress_info: [{ module_number: 5, lessons_data: [
        { lesson_id: 17, lesson_title: "Aula", attendance_status: 0 },
      ] }],
    }], { external_id: "66919", title: "PRM_BRA2429_TER-20" } as never);
    const [attached] = attachAttendanceSchedule([attendance], [{
      id: "catalog-17",
      source_lesson_id: "catalog-17",
      external_class_id: "66919",
      external_class_name: "PRM_BRA2429_TER-20",
      course_index: 17,
      lesson_number: 17,
      title: "Aula",
      theme: "",
      lesson_date: "2026-09-22",
      start_time: "20:00",
      end_time: "21:30",
      status: "",
      lesson_passed: true,
      external_url: "",
      slides_url: "",
      guide_url: "",
      homework_url: "",
      homework_title: "",
      classroom_tasks: [],
    }]);

    expect(attached).toMatchObject({
      lesson_id: "catalog-17",
      lesson_title: "Aula M5.L1",
      lesson_date: "2026-09-22",
      start_time: "20:00",
    });
  });

  it.each([
    "UNEXCUSED_ABSENCE",
    "UNJUSTIFIED",
    "NOT_PRESENT",
    "not_attended",
    "unexcused",
  ])("classifies %s as an absence", (status) => {
    expect(attendanceStatus({ status })).toBe("ABSENT");
  });

  it("classifies explicit absence flags from grouped attendance records", () => {
    expect(attendanceStatus({ is_absent: true })).toBe("ABSENT");
    expect(attendanceStatus({ did_attend: false })).toBe("ABSENT");
    expect(attendanceStatus({ attendance: "unexcused" })).toBe("ABSENT");
  });

  it("returns a traceable 401 without logging submitted credentials", async () => {
    const syncId = "dcc96280-3a27-4353-83ab-9c89822a53b9";
    const log = vi.spyOn(console, "info").mockImplementation(() => undefined);
    try {
      const response = await POST(new NextRequest("https://example.test/api/kodland/sync", {
        method: "POST",
        headers: { "x-sync-id": syncId, "content-type": "application/json" },
        body: JSON.stringify({ username: "private-user", password: "private-password" }),
      }));
      expect(response.status).toBe(401);
      expect(response.headers.get("x-sync-id")).toBe(syncId);
      expect(await response.json()).toEqual({ code: "firebase_session_expired" });
      const output = log.mock.calls.flat().join(" ");
      expect(output).toContain(syncId);
      expect(output).not.toContain("private-user");
      expect(output).not.toContain("private-password");
    } finally {
      log.mockRestore();
    }
  });
});

describe("sync request limits", () => {
  it("never starts more requests than the configured worker limit", async () => {
    let active = 0;
    let peak = 0;
    const result = await mapWithConcurrency([1, 2, 3, 4, 5], 2, async (value) => {
      active += 1;
      peak = Math.max(peak, active);
      await new Promise<void>((resolve) => setTimeout(resolve, 2));
      active -= 1;
      return value * 10;
    });

    expect(result).toEqual([10, 20, 30, 40, 50]);
    expect(peak).toBeLessThanOrEqual(2);
  });
});

describe("completeGroupTimeline", () => {
  it("preserves the complete nested official calendar instead of only its short item page", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({
        items: [{ id: "29", lesson: "M8.L1", lesson_number: 29, date: "2026-10-05" }],
        data: {
          schedule: [
            { id: "29", lesson: "M8.L1", lesson_number: 29, date: "2026-10-05" },
            { id: "30", lesson: "M8.L2", lesson_number: 30, date: "2026-10-19" },
          ],
        },
      }),
    );
    try {
      const result = await completeGroupTimeline("student_groups/61918/schedule_view/", "test-token");
      expect(result).toEqual(expect.arrayContaining([
        expect.objectContaining({ id: "30", date: "2026-10-19" }),
      ]));
    } finally {
      fetchMock.mockRestore();
    }
  });
});

describe("correctionUrlFor", () => {
  it("builds a task review URL for the specific student when the API has no direct link", () => {
    expect(correctionUrlFor({
      link: "",
      taskId: "134665",
      studentId: "1874729",
      groupId: "62934",
    })).toBe("https://learn.kodland.org/pt/task/134665/check/1874729");
  });

  it("adds the student to a generic Kodland task check link", () => {
    expect(correctionUrlFor({
      link: "https://learn.kodland.org/pt/task/134665/check/",
      taskId: "134665",
      studentId: "1874729",
      groupId: "62934",
    })).toBe("https://learn.kodland.org/pt/task/134665/check/1874729");
  });
});

const students = [
  {
    id: "student-1",
    external_id: "2913535",
    name: "Lucas Martin",
    phone: "",
    status: "active",
    progress_summary: "",
    external_class_id: "61918",
    external_class_name: "PRM_BRA1919_SEG-19",
  },
];

describe("extrasFromTeacherAgenda", () => {
  it("imports availability hours registered for each weekday", () => {
    expect(
      availabilityFromTeacherTimetable([
        {
          id: 1,
          day_of_week: "wednesday",
          start_hour: "19:00:00",
          end_hour: "22:00:00",
        },
      ]),
    ).toEqual([
      {
        id: "availability-1",
        weekday: 2,
        start_time: "19:00",
        end_time: "22:00",
      },
    ]);
  });
  it("imports the provider payload and converts UTC hours to teacher time", () => {
    const [extra] = extrasFromTeacherAgenda(
      [
        {
          extra_lesson_id: 9901,
          start_time: "2026-10-07T22:00:00Z",
          end_time: "2026-10-07T23:00:00Z",
          student_full_name: "Lucas Martin",
        },
      ],
      students,
    );
    expect(extra).toMatchObject({
      id: "kodland-extra-9901",
      student_name: "Lucas Martin",
      lesson_date: "2026-10-07",
      start_time: "19:00",
      end_time: "20:00",
      completed: false,
    });
  });
  it("queries the current and upcoming teacher-calendar weeks", () => {
    expect(
      teacherCalendarWeekDates(new Date("2026-10-07T12:00:00.000Z")),
    ).toEqual(["2026-09-28", "2026-10-05", "2026-10-12", "2026-10-19"]);
  });

  it("imports the event shape used by the teacher timetable", () => {
    const [extra] = extrasFromTeacherAgenda(
      [
        {
          id: 8801,
          start: "2026-10-07T19:00:00-03:00",
          end: "2026-10-07T20:00:00-03:00",
          title: "- Lucas Martin",
        },
      ],
      students,
    );

    expect(extra).toMatchObject({
      id: "kodland-extra-8801",
      external_student_id: "2913535",
      student_name: "Lucas Martin",
      lesson_date: "2026-10-07",
      start_time: "19:00",
      end_time: "20:00",
      completed: false,
    });
  });
});

describe("extra lesson reconciliation", () => {
  it("reads completion from the report endpoint and outcome used by Kodland", async () => {
    const fetchMock = vi.spyOn(globalThis, "fetch").mockResolvedValue(
      Response.json({ outcome: "completed", comment: "Aula realizada" }),
    );
    try {
      expect(await extraLessonReportWasCompleted("extra-778", "test-token")).toBe(true);
      expect(fetchMock.mock.calls[0][0]).toBe(
        "https://backoffice.kodland.org/api/v2/extra_lesson_reports/by_extra_lesson/extra-778/",
      );
      fetchMock.mockResolvedValueOnce(Response.json({ outcome: "cancelled" }));
      expect(await extraLessonReportWasCompleted("extra-778", "test-token")).toBe(false);
    } finally {
      fetchMock.mockRestore();
    }
  });
  it("treats an approved request with a recording as a completed financial lesson", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "approved-extra",
          is_extra: true,
          date: "2026-10-14",
          start_time: "19:00",
          end_time: "20:00",
          status: "Approved",
          recording_url: "https://recordings.example/approved-extra",
        },
      ],
      students[0],
      "2026-10-14",
      new Date("2026-10-14T20:01:00-03:00"),
    );

    expect(extra.completed).toBe(true);
  });

  it("uses an explicit completed status when a stale boolean flag is false", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "stale-completion-flag",
          is_extra: true,
          date: "2026-10-03",
          start_time: "18:00",
          completed: false,
          lesson_status: "Conducted",
        },
      ],
      students[0],
      "2026-10-10",
    );

    expect(extra.completed).toBe(true);
  });

  it("keeps a cancelled extra pending even when a stale completion flag is true", () => {
    const [extra] = extrasFromStudentAgenda(
      [{
        extra_lesson_id: "cancelled-extra",
        is_extra: true,
        date: "2026-10-03",
        start_time: "18:00",
        end_time: "19:00",
        completed: true,
        status: "Cancelled",
      }],
      students[0],
      "2026-10-10",
    );

    expect(extra.completed).toBe(false);
  });

  it("keeps a same-day extra pending until its scheduled end", () => {
    const payload = [{
      extra_lesson_id: "today-extra",
      is_extra: true,
      date: "2026-10-14",
      start_time: "19:00",
      end_time: "20:00",
      completed: true,
      status: "Completed",
    }];

    const [beforeEnd] = extrasFromStudentAgenda(
      payload,
      students[0],
      "2026-10-14",
      new Date("2026-10-14T19:30:00-03:00"),
    );
    const [afterEnd] = extrasFromStudentAgenda(
      payload,
      students[0],
      "2026-10-14",
      new Date("2026-10-14T20:01:00-03:00"),
    );

    expect(beforeEnd.completed).toBe(false);
    expect(afterEnd.completed).toBe(true);
  });

  it("does not treat an approved request without a recording as completed", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "approved-without-recording",
          is_extra: true,
          date: "2026-10-14",
          start_time: "19:00",
          status: "Approved",
        },
      ],
      students[0],
      "2026-10-14",
    );

    expect(extra.completed).toBe(false);
  });

  it("uses an available recording when the provider has no lesson state", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "recorded-extra",
          is_extra: true,
          date: "2026-10-14",
          start_time: "19:00",
          end_time: "20:00",
          recording_url: "https://recordings.example/recorded-extra",
        },
      ],
      students[0],
      "2026-10-14",
      new Date("2026-10-14T20:01:00-03:00"),
    );

    expect(extra.completed).toBe(true);
  });

  it("keeps the booking identifier needed to verify a recording separately", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "approved-extra-with-booking",
          booking_id: "booking-8842",
          is_extra: true,
          date: "2026-10-07",
          start_time: "20:00",
          status: "Approved",
        },
      ],
      students[0],
      "2026-10-13",
    );

    expect(extra).toMatchObject({
      completed: false,
      request_id: "approved-extra-with-booking",
      recording_booking_id: "booking-8842",
    });
  });

  it("recognizes the completed result in the additional-lesson report", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "completed-extra-request",
          is_extra: true,
          date: "2026-10-07",
          start_time: "20:00",
          result: "Completed",
          status: "Approved",
        },
      ],
      students[0],
      "2026-10-13",
    );

    expect(extra).toMatchObject({
      completed: true,
      request_id: "completed-extra-request",
    });
  });

  it("uses the teacher calendar's rescheduled slot without losing completion", () => {
    const [scheduled] = extrasFromTeacherAgenda(
      [
        {
          extra_lesson_id: "rescheduled-extra",
          start_time: "2026-10-21T22:00:00Z",
          end_time: "2026-10-21T23:00:00Z",
          student_full_name: "Lucas Martin",
        },
      ],
      students,
      "2026-10-21",
    );
    const [completed] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "rescheduled-extra",
          is_extra: true,
          date: "2026-10-14",
          start_time: "19:00",
          end_time: "20:00",
          completed: true,
          status: "Completed",
        },
      ],
      students[0],
      "2026-10-14",
      new Date("2026-10-14T20:01:00-03:00"),
    );

    expect(mergeExtraLessons([scheduled], [completed])).toEqual([
      expect.objectContaining({
        id: "kodland-extra-rescheduled-extra",
        lesson_date: "2026-10-21",
        start_time: "19:00",
        completed: true,
      }),
    ]);
  });

  it("updates a pending calendar extra when the student agenda confirms the same slot", () => {
    const [scheduled] = extrasFromTeacherAgenda(
      [
        {
          id: "calendar-event-109",
          start: "2026-10-03T18:00:00-03:00",
          end: "2026-10-03T19:00:00-03:00",
          student_full_name: "Lucas Martin",
        },
      ],
      students,
      "2026-10-10",
    );
    const [completed] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "student-extra-778",
          is_extra: true,
          date: "2026-10-03",
          start_time: "18:00",
          lesson_completed: true,
          status: "Conducted",
        },
      ],
      students[0],
      "2026-10-10",
    );

    expect(mergeExtraLessons([scheduled], [completed])).toEqual([
      expect.objectContaining({
        id: "kodland-extra-calendar-event-109",
        lesson_date: "2026-10-03",
        start_time: "18:00",
        completed: true,
      }),
    ]);
  });

  it("keeps a future extra pending even when its payload is prematurely marked complete", () => {
    const [extra] = extrasFromStudentAgenda(
      [
        {
          extra_lesson_id: "future-extra",
          is_extra: true,
          date: "2026-10-14",
          start_time: "19:00",
          completed: true,
          status: "Completed",
        },
      ],
      students[0],
      "2026-10-08",
    );

    expect(extra.completed).toBe(false);
  });
});
