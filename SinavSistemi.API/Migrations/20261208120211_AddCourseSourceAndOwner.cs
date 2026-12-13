using Microsoft.EntityFrameworkCore.Migrations;

#nullable disable

namespace SinavSistemi.API.Migrations
{
    /// <inheritdoc />
    public partial class AddCourseSourceAndOwner : Migration
    {
        /// <inheritdoc />
        protected override void Up(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.AddColumn<string>(
                name: "CreatedByEmail",
                table: "Courses",
                type: "text",
                nullable: true);

            migrationBuilder.AddColumn<string>(
                name: "Source",
                table: "Courses",
                type: "text",
                nullable: false,
                defaultValue: "");
        }

        /// <inheritdoc />
        protected override void Down(MigrationBuilder migrationBuilder)
        {
            migrationBuilder.DropColumn(
                name: "CreatedByEmail",
                table: "Courses");

            migrationBuilder.DropColumn(
                name: "Source",
                table: "Courses");
        }
    }
}
